<?php
namespace App\Http\Controllers;
use App\Models\User;
use App\Services\Billing;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{Auth,DB,Hash,RateLimiter,Storage};
use Illuminate\Validation\{Rule,ValidationException};
use Illuminate\Database\QueryException;
class Portal {
 private function actor(Request $r): User { $u=$r->user(); abort_unless($u && $u->active,403); return $u; }
 private function owner(Request $r): User { $u=$this->actor($r);abort_unless($u->role==='owner',403);return $u; }
 private function staff(Request $r): User { $u=$this->actor($r);abort_unless($u->role==='owner'||($u->role==='manager'&&$u->building_id!==null),403);return $u; }
 private function scope(User $u,int $building): void {abort_unless($u->role==='owner'||($u->role==='manager'&&(int)$u->building_id===$building),403);}
 private function audit(?User $u,string $action,?string $entity=null,?int $id=null): void {DB::table('audit_logs')->insert(['user_id'=>$u?->id,'action'=>$action,'entity'=>$entity,'entity_id'=>$id,'created_at'=>now(),'updated_at'=>now()]);}
 private function fail(string $key,string $message): never {throw ValidationException::withMessages([$key=>$message]);}
 private function settings(): object {return DB::table('business_settings')->where('id',1)->first();}
 public function publicSettings(){ $s=$this->settings();return response()->json(['name'=>$s->name,'tagline'=>$s->tagline,'accent'=>$s->accent,'logo_path'=>$s->logo_path]);}
 public function csrf(){return response()->json(['token'=>csrf_token()])->header('Cache-Control','no-store');}
 public function login(Request $r){
  $v=$r->validate(['mode'=>'required|in:staff,tenant','identifier'=>'required|string|max:255','secret'=>'required|string|max:72']);
  $tenant=$v['mode']==='tenant';$id=$tenant?trim($v['identifier']):strtolower(trim($v['identifier']));
  $key='login:'.hash('sha256',$v['mode'].'|'.$id);$ip='login-ip:'.hash('sha256',(string)$r->ip());
  if(RateLimiter::tooManyAttempts($key,5)||RateLimiter::tooManyAttempts($ip,30))abort(429,'Too many attempts. Try again later.');
  $u=User::where($tenant?'phone':'email',$id)->whereIn('role',$tenant?['tenant']:['owner','manager'])->first();
  $valid=strlen($v['secret'])<=72&&Hash::check($v['secret'],$u?->password ?? '$2y$12$C6UzMDM.H6dfI/f/IKcEe.5l6PDRPjVnmp8B5CLjVx1DfVfX3jLxK');
  if(!$valid||!$u||!$u->active||($tenant&&!preg_match('/^\d{4}$/D',$v['secret']))){RateLimiter::hit($key,900);RateLimiter::hit($ip,900);$this->fail('identifier','Invalid sign-in details.');}
  RateLimiter::clear($key);Auth::guard('web')->login($u);$r->session()->regenerate();$this->audit($u,'login');return response()->json(['user'=>$u,'token'=>csrf_token()]);
 }
 public function me(Request $r){return $this->actor($r);}
 public function logout(Request $r){if($r->user()) $this->audit($r->user(),'logout');Auth::guard('web')->logout();$r->session()->invalidate();$r->session()->regenerateToken();return response()->json(['token'=>csrf_token()]);}
 public function changePin(Request $r){$u=$this->actor($r);abort_unless($u->role==='tenant',403);$v=$r->validate(['current_pin'=>'required|digits:4','pin'=>'required|digits:4|different:current_pin|confirmed']);$key='pin:'.$u->id;if(RateLimiter::tooManyAttempts($key,5))abort(429,'Too many attempts. Try again later.');if(!Hash::check($v['current_pin'],$u->password)){RateLimiter::hit($key,900);$this->fail('current_pin','Incorrect PIN.');}RateLimiter::clear($key);DB::transaction(function()use($u,$v){$u->update(['password'=>Hash::make($v['pin']),'must_change_pin'=>false]);DB::table('sessions')->where('user_id',$u->id)->delete();$this->audit($u,'pin_changed');});$r->session()->regenerate();return response()->json(['user'=>$u->fresh(),'token'=>csrf_token()]);}
 private function bedsQuery(){return DB::table('beds as b')->join('rooms as r','r.id','=','b.room_id')->join('floors as f','f.id','=','r.floor_id')->join('buildings as p','p.id','=','f.building_id')->leftJoin('occupancies as o','o.bed_id','=','b.id')->leftJoin('tenants as t','t.id','=','o.tenant_id')->leftJoin('users as u','u.id','=','t.user_id')->select('b.id','b.name','b.monthly_rent','r.id as room_id','r.name as room','f.id as floor_id','f.name as floor','p.id as building_id','p.name as building','o.tenant_id','u.name as tenant_name')->orderBy('p.name')->orderBy('f.name')->orderBy('r.name')->orderBy('b.name');}
 private function bedBuilding(int $id): int {$b=$this->bedsQuery()->where('b.id',$id)->first();abort_unless($b,404);return (int)$b->building_id;}
 public function workspace(Request $r){$u=$this->staff($r);$building=$u->role==='manager'?$u->building_id:null;
  $buildings=DB::table('buildings')->when($building,fn($q)=>$q->where('id',$building))->orderBy('name')->get();$ids=$buildings->pluck('id');
  $floors=DB::table('floors')->whereIn('building_id',$ids)->orderBy('name')->get();$rooms=DB::table('rooms')->whereIn('floor_id',$floors->pluck('id'))->orderBy('name')->get();$beds=$this->bedsQuery()->whereIn('p.id',$ids)->get();
  $invoices=DB::table('invoices as i')->where('i.month',now()->startOfMonth()->toDateString())->whereIn('i.tenant_id',$beds->pluck('tenant_id')->filter())->select('i.*')->get()->keyBy('tenant_id');
  $invoiceIds=$invoices->pluck('id');
  $charges=DB::table('invoice_items')->whereIn('invoice_id',$invoiceIds)->groupBy('invoice_id')->selectRaw('invoice_id, SUM(amount_paise) AS total')->pluck('total','invoice_id');
  $paid=DB::table('payments')->whereIn('invoice_id',$invoiceIds)->where('status','confirmed')->groupBy('invoice_id')->selectRaw('invoice_id, SUM(amount_paise) AS total')->pluck('total','invoice_id');
  foreach($beds as $bed){
      $invoice=$invoices->get($bed->tenant_id);
      $bed->billing_status=$invoice?((int)($charges[$invoice->id]??0)<=(int)($paid[$invoice->id]??0)?'paid':($invoice->due_on<now()->toDateString()?'late':'due')):'occupied';
  }

  $tenants=DB::table('tenants as t')->join('users as u','u.id','=','t.user_id')->leftJoin('occupancies as o','o.tenant_id','=','t.id')->leftJoin('tenancies as n','n.id','=','o.tenancy_id')->leftJoin('beds as b','b.id','=','o.bed_id')->leftJoin('rooms as r','r.id','=','b.room_id')->leftJoin('floors as f','f.id','=','r.floor_id')->leftJoin('buildings as p','p.id','=','f.building_id')->when($building,fn($q)=>$q->where('p.id',$building))->select('t.id','u.name','u.phone','u.active','t.billing_starts_on','t.billing_due_day','t.emergency_phone','t.address','o.bed_id','p.name as building','f.name as floor','r.name as room','b.name as bed','n.started_on','n.monthly_rent','n.agreed_deposit')->orderBy('u.name')->get();
  if ($u->role === 'owner') {
      $details = DB::table('tenants')->whereIn('id', $tenants->pluck('id'))
          ->get(['id', 'emergency_name', 'profile_due_on', 'created_at'])->keyBy('id');
      $identity = DB::table('resident_documents')->whereIn('tenant_id', $tenants->pluck('id'))
          ->where('kind', 'identity')->pluck('status', 'tenant_id');
      foreach ($tenants as $tenant) {
          $detail = $details->get($tenant->id);
          $tenant->profile_incomplete = blank($tenant->address) || blank($detail->emergency_name)
              || blank($tenant->emergency_phone) || !in_array($identity->get($tenant->id), ['submitted', 'verified', 'external_received'], true);
          $tenant->profile_overdue = $tenant->profile_incomplete
              && ($detail->profile_due_on ?? \Illuminate\Support\Carbon::parse($detail->created_at)->addDays(7)->toDateString()) < now()->toDateString();
      }
  }
  return ['settings'=>$this->settings(),'buildings'=>$buildings,'floors'=>$floors,'rooms'=>$rooms,'beds'=>$beds,'tenants'=>$tenants,'staff'=>$u->role==='owner'?User::where('role','manager')->orderBy('name')->get():[],'audit'=>$u->role==='owner'?DB::table('audit_logs as a')->leftJoin('users as u','u.id','=','a.user_id')->select('a.id','a.action','a.entity','a.entity_id','a.created_at','u.name as actor')->latest('a.id')->limit(30)->get():[]];
 }
 public function property(Request $r,string $kind,?int $id=null){$u=$this->owner($r);$map=['buildings'=>null,'floors'=>'building_id','rooms'=>'floor_id','beds'=>'room_id'];abort_unless(array_key_exists($kind,$map),404);$parent=$map[$kind];
  if($id)abort_unless(DB::table($kind)->where('id',$id)->exists(),404);
  if($r->isMethod('delete')){try{DB::transaction(function()use($kind,$id,$u){DB::table($kind)->where('id',$id)->delete();$this->audit($u,'deleted',$kind,$id);});}catch(QueryException $e){$this->fail('name','Cannot delete while linked records exist.');}return response()->noContent();}
  $rules=['name'=>'required|string|max:'.($kind==='buildings'?100:80)];if($parent)$rules[$parent]=['required','integer','exists:'.(['floors'=>'buildings','rooms'=>'floors','beds'=>'rooms'][$kind]).',id'];if($kind==='buildings')$rules['address']='nullable|string|max:255';if($kind==='beds')$rules['monthly_rent']='required|numeric|min:0|max:999999999.99';$v=$r->validate($rules);
  if($id&&$parent&&(int)DB::table($kind)->where('id',$id)->value($parent)!==(int)$v[$parent])$this->fail($parent,'Parent cannot be changed after creation.');
  $duplicate=DB::table($kind)->where('name',$v['name'])->when($parent,fn($q)=>$q->where($parent,$v[$parent]))->when($id,fn($q)=>$q->where('id','!=',$id))->exists();if($duplicate)$this->fail('name','This name is already in use.');
  try{$result=DB::transaction(function()use($id,$kind,$v,$u){if($id){DB::table($kind)->where('id',$id)->update($v+['updated_at'=>now()]);$result=$id;}else $result=DB::table($kind)->insertGetId($v+['created_at'=>now(),'updated_at'=>now()]);$this->audit($u,$id?'updated':'created',$kind,$result);return $result;});}catch(QueryException $e){$this->fail('name','Could not save. Check duplicate names or linked records.');}return ['id'=>$result];
 }
 public function addTenant(Request $request)
 {
     $actor = $this->staff($request);
     $input = $request->validate([
         'name' => 'required|string|max:120',
         'phone' => 'required|regex:/^[6-9][0-9]{9}$/|unique:users,phone',
         'pin' => 'required|digits:4',
         'bed_id' => 'required|integer|exists:beds,id',
         'started_on' => 'required|date_format:Y-m-d|before_or_equal:today',
         'monthly_rent' => 'required|numeric|min:0|max:10000000',
         'agreed_deposit' => 'required|numeric|min:0|max:10000000',
         'emergency_phone' => 'nullable|regex:/^[0-9+ -]{8,20}$/',
         'address' => 'nullable|string|max:1000',
         'admission_type' => 'nullable|in:new,existing',
         'checkin_id' => 'nullable|integer|exists:checkin_submissions,id',
         'next_due_on' => 'required_if:admission_type,existing|nullable|date_format:Y-m-d',
         'opening_balance' => 'nullable|numeric|min:0|max:10000000',
         'deposit_held' => 'nullable|numeric|min:0|lte:agreed_deposit',
     ]);
     $existing = ($input['admission_type'] ?? 'new') === 'existing';
     $due = $existing ? \Carbon\CarbonImmutable::parse($input['next_due_on']) : null;
     if ($existing && ($due->toDateString() < $input['started_on'] || $due->startOfMonth() < now()->startOfMonth())) {
         $this->fail('next_due_on', 'Select a due date in the current or a future billing month, on or after check-in.');
     }
     $this->scope($actor, $this->bedBuilding($input['bed_id']));
     if (!$existing && (float) ($input['opening_balance'] ?? 0) > 0) {
         $this->fail('opening_balance', 'Opening dues are only for existing residents.');
     }
     try {
         $id = DB::transaction(function () use ($actor, $input, $existing, $due) {
             $billing = app(Billing::class);
             $settings = $billing->lock();
             $submission = null;
             if (!empty($input['checkin_id'])) {
                 abort_unless($actor->role === 'owner', 403);
                 $submission = DB::table('checkin_submissions')->where('id', $input['checkin_id'])->lockForUpdate()->first();
                 abort_unless($submission && $submission->status === 'pending' && $submission->phone === $input['phone'], 409, 'Check-in is already processed or mobile number differs.');
             }
             $building = $this->bedBuilding($input['bed_id']);
             $this->scope($actor, $building);
             $starts = $existing ? $due->startOfMonth()->toDateString() : null;
             $overlapFrom = $starts ?? substr($input['started_on'], 0, 7).'-01';
             if (DB::table('electricity_readings')->where('building_id', $building)->where('month', '>=', $overlapFrom)->exists()) {
                 $this->fail('started_on', 'Date overlaps finalized electricity.');
             }
             DB::table('beds')->where('id', $input['bed_id'])->lockForUpdate()->first();
             if (DB::table('tenancies')->where('bed_id', $input['bed_id'])->where(fn ($query) => $query->whereNull('ended_on')->orWhere('ended_on', '>', $input['started_on']))->exists()
                 || DB::table('occupancies')->where('bed_id', $input['bed_id'])->exists()) {
                 $this->fail('bed_id', 'This bed has overlapping occupancy history.');
             }
             $person = User::create([
                 'name' => $input['name'], 'phone' => $input['phone'],
                 'password' => Hash::make($input['pin']), 'role' => 'tenant', 'must_change_pin' => true,
             ]);
             $id = DB::table('tenants')->insertGetId([
                 'user_id' => $person->id, 'emergency_phone' => $input['emergency_phone'] ?? null,
                 'address' => $input['address'] ?? null, 'billing_starts_on' => $starts,
                 'billing_due_day' => $due?->day,
                 'opening_balance_paise' => \App\Services\BillingMath::paise($input['opening_balance'] ?? 0),
                 'created_at' => now(), 'updated_at' => now(),
             ]);
             $stay = DB::table('tenancies')->insertGetId([
                 'tenant_id' => $id, 'bed_id' => $input['bed_id'], 'started_on' => $input['started_on'],
                 'monthly_rent' => $input['monthly_rent'], 'agreed_deposit' => $input['agreed_deposit'],
                 'created_at' => now(), 'updated_at' => now(),
             ]);
             DB::table('occupancies')->insert([
                 'tenant_id' => $id, 'bed_id' => $input['bed_id'], 'tenancy_id' => $stay,
                 'created_at' => now(), 'updated_at' => now(),
             ]);
             $held = \App\Services\BillingMath::paise($input['deposit_held'] ?? 0);
             if ($held > 0) {
                 DB::table('deposit_transactions')->insert([
                     'tenant_id' => $id, 'recorded_by' => $actor->id, 'kind' => 'received',
                     'amount_paise' => $held, 'note' => $existing ? 'Opening deposit already held' : 'Deposit received at admission',
                     'request_key' => (string) \Illuminate\Support\Str::uuid(),
                     'created_at' => now(), 'updated_at' => now(),
                 ]);
             }
             $billing->syncRent($id, now()->startOfMonth()->toDateString(), $settings);
             if ($submission) {
                 DB::table('checkin_submissions')->where('id', $submission->id)->update(['tenant_id' => $id, 'status' => 'admitted', 'updated_at' => now()]);
             }
             $this->audit($actor, $existing ? 'existing_resident_registered' : 'admitted', 'tenant', $id);
             return $id;
         }, 3);
     } catch (QueryException $exception) {
         $this->fail('bed_id', 'Admission could not be saved. Check bed and mobile number.');
     }
     return response()->json(['id' => $id], 201);
 }
 private function tenantAccess(User $u,int $id): object {$t=DB::table('tenants')->where('id',$id)->first();abort_unless($t,404);if($u->role==='manager'){$o=DB::table('occupancies')->where('tenant_id',$id)->first();abort_unless($o,403);$this->scope($u,$this->bedBuilding($o->bed_id));}return $t;}
 public function editTenant(Request $r,int $id){$u=$this->staff($r);$t=$this->tenantAccess($u,$id);$v=$r->validate(['name'=>'required|string|max:120','emergency_phone'=>'nullable|regex:/^[0-9+ -]{8,20}$/','address'=>'nullable|string|max:1000']);DB::transaction(function()use($u,$id,$t,$v){User::whereKey($t->user_id)->update(['name'=>$v['name']]);DB::table('tenants')->where('id',$id)->update(['emergency_phone'=>$v['emergency_phone']??null,'address'=>$v['address']??null,'updated_at'=>now()]);$this->audit($u,'updated','tenant',$id);});return ['id'=>$id];}
 public function transfer(Request $r,int $id){$u=$this->staff($r);$this->tenantAccess($u,$id);$v=$r->validate(['bed_id'=>'required|integer|exists:beds,id','monthly_rent'=>'required|numeric|min:0|max:999999999.99']);$this->scope($u,$this->bedBuilding($v['bed_id']));try{DB::transaction(function()use($id,$v,$u){$billing=app(Billing::class);$settings=$billing->lock();$o=DB::table('occupancies')->where('tenant_id',$id)->lockForUpdate()->first();abort_unless($o,409,'No active tenancy.');$this->scope($u,$this->bedBuilding($o->bed_id));if((int)$o->bed_id===(int)$v['bed_id'])$this->fail('bed_id','Choose another bed.');DB::table('beds')->whereIn('id',[$o->bed_id,$v['bed_id']])->orderBy('id')->lockForUpdate()->get();if(DB::table('occupancies')->where('bed_id',$v['bed_id'])->exists())$this->fail('bed_id','Bed already occupied.');$old=DB::table('tenancies')->where('id',$o->tenancy_id)->first();$today=now()->toDateString();DB::table('tenancies')->where('id',$old->id)->update(['ended_on'=>$today,'updated_at'=>now()]);$n=DB::table('tenancies')->insertGetId(['tenant_id'=>$id,'bed_id'=>$v['bed_id'],'started_on'=>$today,'monthly_rent'=>$v['monthly_rent'],'agreed_deposit'=>$old->agreed_deposit,'created_at'=>now(),'updated_at'=>now()]);DB::table('occupancies')->where('id',$o->id)->update(['bed_id'=>$v['bed_id'],'tenancy_id'=>$n,'updated_at'=>now()]);$billing->syncRent($id,now()->startOfMonth()->toDateString(),$settings);$this->audit($u,'transferred','tenant',$id);});}catch(QueryException $e){$this->fail('bed_id','Transfer conflict. Refresh and try again.');}return ['id'=>$id];}
 public function history(Request $r,int $id){$u=$this->staff($r);$this->tenantAccess($u,$id);$q=DB::table('tenancies as n')->join('beds as b','b.id','=','n.bed_id')->join('rooms as r','r.id','=','b.room_id')->join('floors as f','f.id','=','r.floor_id')->join('buildings as p','p.id','=','f.building_id')->where('n.tenant_id',$id);if($u->role==='manager')$q->where('p.id',$u->building_id);return $q->select('n.*','b.name as bed','r.name as room','f.name as floor','p.name as building')->latest('n.id')->get();}
 public function tenantHome(Request $request): array
 {
     $user = $this->actor($request);
     abort_unless($user->role === 'tenant' && !$user->must_change_pin, 403);
     $tenant = DB::table('tenants')->where('user_id', $user->id)->first();
     abort_unless($tenant, 404);
     $bed = $this->bedsQuery()->where('o.tenant_id', $tenant->id)->first();
     $stay = DB::table('tenancies')->where('tenant_id', $tenant->id)->latest('id')->first();
     $settings = $this->settings();
     $next = now()->startOfMonth();
     if ($tenant->billing_starts_on && $tenant->billing_starts_on > $next->toDateString()) {
         $next = \Carbon\Carbon::parse($tenant->billing_starts_on);
     } elseif (DB::table('invoices')->where('tenant_id', $tenant->id)->where('month', $next->toDateString())->exists()) {
         $next = $next->addMonth();
     }
     $due = $next->day(min($tenant->billing_due_day ?? $settings->rent_due_day, $next->daysInMonth))->toDateString();
     return [
         'profile' => ['name' => $user->name, 'phone' => $user->phone, 'emergency_phone' => $tenant->emergency_phone],
         'bed' => $bed, 'tenancy' => $stay, 'food_enabled' => (bool) $settings->food_enabled,
         'deposit_held_paise' => app(Billing::class)->depositBalance((int) $tenant->id),
         'next_billing_due' => $bed ? $due : null,
     ];
 }
 public function addStaff(Request $r){$u=$this->owner($r);$v=$r->validate(['name'=>'required|string|max:120','email'=>'required|email|max:255|unique:users,email','password'=>'required|string|min:12|max:72','building_id'=>'required|integer|exists:buildings,id']);if(strlen($v['password'])>72)$this->fail('password','Password must be no more than 72 bytes.');$p=DB::transaction(function()use($u,$v){$p=User::create(['name'=>$v['name'],'email'=>strtolower($v['email']),'password'=>Hash::make($v['password']),'building_id'=>$v['building_id'],'role'=>'manager']);$this->audit($u,'created','manager',$p->id);return $p;});return response()->json($p,201);}
 public function staffStatus(Request $r,int $id){$u=$this->owner($r);$p=User::whereKey($id)->where('role','manager')->firstOrFail();$v=$r->validate(['active'=>'required|boolean']);DB::transaction(function()use($u,$p,$v){$p->update($v);DB::table('sessions')->where('user_id',$p->id)->delete();$this->audit($u,$v['active']?'enabled':'disabled','manager',$p->id);});return $p;}
 public function resetPin(Request $r,int $id){$u=$this->owner($r);$t=$this->tenantAccess($u,$id);$v=$r->validate(['pin'=>'required|digits:4']);DB::transaction(function()use($t,$v,$u,$id){User::whereKey($t->user_id)->update(['password'=>Hash::make($v['pin']),'must_change_pin'=>true]);DB::table('sessions')->where('user_id',$t->user_id)->delete();$this->audit($u,'pin_reset','tenant',$id);});return ['id'=>$id];}
 public function saveSettings(Request $r){$u=$this->owner($r);$v=$r->validate(['name'=>'required|string|max:100','tagline'=>'required|string|max:160','accent'=>'required|regex:/^#[0-9a-fA-F]{6}$/','rent_due_day'=>'required|integer|min:1|max:28','food_enabled'=>'required|boolean','default_deposit'=>'required|numeric|min:0|max:999999999.99']);DB::transaction(function()use($u,$v){DB::table('business_settings')->where('id',1)->update($v+['updated_at'=>now()]);$this->audit($u,'updated','settings',1);});return $this->settings();}
 public function logo(Request $r){$u=$this->owner($r);$r->validate(['logo'=>'required|image|mimes:png,jpg,jpeg,webp|max:2048|dimensions:max_width=1600,max_height=1600']);$old=$this->settings()->logo_path;$path=$r->file('logo')->store('logos','branding');DB::table('business_settings')->where('id',1)->update(['logo_path'=>'/branding/'.$path,'updated_at'=>now()]);if($old&&str_starts_with($old,'/branding/logos/'))Storage::disk('branding')->delete(substr($old,10));$this->audit($u,'logo_updated','settings',1);return $this->settings();}
}
