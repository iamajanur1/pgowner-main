<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class RegistryController
{
    private const STATUSES = ['planned','active','paused','suspended','archived','pending_deletion','deleted'];
    private const ENQUIRY_STATES = ['new','contacted','qualified','converted','closed'];
    private function audit(Request $request, string $action, int $id): void
    {
        DB::table('central_audit')->insert(['admin_id'=>$request->user()->id,'action'=>$action,'entity_id'=>$id,'created_at'=>now()]);
    }
    private function page(Request $request): int { return (int) ($request->validate(['page'=>'sometimes|integer|min:1|max:10000'])['page'] ?? 1); }
    private function search(Request $request): string { return trim((string) ($request->validate(['q'=>'nullable|string|max:100'])['q'] ?? '')); }
    public function dashboard(): array
    {
        $today = now()->toDateString(); $until = now()->addDays(30)->toDateString();
        $renewals = DB::table('central_clients')->whereIn('status',['planned','active','paused'])->where(function ($q) use ($until) { $q->where('hosting_renewal','<=',$until)->orWhere('maintenance_renewal','<=',$until); });
        $receipts = DB::table('central_receipts')->whereNull('voided_at');
        return [
            'clients'=>DB::table('central_clients')->whereNotIn('status',['archived','pending_deletion','deleted'])->count(),
            'active'=>DB::table('central_clients')->where('status','active')->count(),
            'enquiries'=>DB::table('central_enquiries')->where('status','new')->count(),
            'renewals'=>(clone $renewals)->count(),
            'month_revenue_paise'=>(int)(clone $receipts)->whereBetween('received_on',[now()->startOfMonth()->toDateString(),$today])->sum('amount_paise'),
            'total_revenue_paise'=>(int)$receipts->sum('amount_paise'),
            'recent_clients'=>DB::table('central_clients')->latest('id')->limit(5)->get(['id','code','name','slug','status','version']),
            'renewal_clients'=>$renewals->orderBy('id')->limit(8)->get(['id','code','name','hosting_renewal','maintenance_renewal']),
            'recent_enquiries'=>DB::table('central_enquiries')->latest('id')->limit(5)->get(['id','business','name','status','created_at']),
        ];
    }
    public function clients(Request $request)
    {
        $q=DB::table('central_clients'); $term=$this->search($request);
        $status=$request->validate(['status'=>['nullable',Rule::in(self::STATUSES)]])['status']??null;
        if ($term !== '') $q->where(function($q) use ($term) { foreach (['name','code','slug','owner_name','city'] as $column) $q->orWhere($column,'like','%'.$term.'%'); });
        if ($status) $q->where('status',$status); else $q->where('status','!=','deleted');
        return $q->latest('id')->paginate(20,['*'],'page',$this->page($request));
    }
    private function clientData(Request $request, ?int $id): array
    {
        $request->merge(['slug'=>strtolower(trim((string)$request->input('slug')))]);
        return $request->validate([
            'name'=>'required|string|max:150','slug'=>['required','string','max:63','regex:/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/',Rule::notIn(['www','admin','demo','api','mail','smtp','ftp','autodiscover','cpanel','webmail','support','status']),Rule::unique('central_clients','slug')->ignore($id)],
            'owner_name'=>'required|string|max:120','email'=>'nullable|email:rfc|max:255','phone'=>'nullable|string|max:30','city'=>'nullable|string|max:120','hosting_provider'=>'nullable|string|max:120','version'=>'nullable|string|max:40','package'=>'nullable|string|max:80',
            'status'=>['required',Rule::in(self::STATUSES)],'installed_on'=>'nullable|date_format:Y-m-d','hosting_renewal'=>'nullable|date_format:Y-m-d','maintenance_renewal'=>'nullable|date_format:Y-m-d','directory_enabled'=>'required|boolean','notes'=>'nullable|string|max:4000',
        ]);
    }
    public function saveClient(Request $request, ?int $id=null)
    {
        if ($id !== null) abort_unless(DB::table('central_clients')->where('id',$id)->exists(),404);
        $data=$this->clientData($request,$id);
        $id=DB::transaction(function() use($request,$id,$data) {
            if ($id === null) { abort_unless(in_array($data['status'],['planned','active'],true),422,'Register a planned or active business.'); $id=DB::table('central_clients')->insertGetId($data+['code'=>'PG-'.strtoupper(Str::random(10)),'created_at'=>now(),'updated_at'=>now()]); $this->audit($request,'client.created',$id); }
            else { $current=DB::table('central_clients')->where('id',$id)->lockForUpdate()->first(); abort_unless($current && $current->status!=='deleted' && $data['status']===$current->status,409,'Change business status using Business lifecycle.'); DB::table('central_clients')->where('id',$id)->update($data+['updated_at'=>now()]); $this->audit($request,'client.updated',$id); }
            return $id;
        });
        return DB::table('central_clients')->where('id',$id)->first();
    }
    public function enquiries(Request $request)
    {
        $q=DB::table('central_enquiries'); $term=$this->search($request);
        $status=$request->validate(['status'=>['nullable',Rule::in(self::ENQUIRY_STATES)]])['status']??null;
        if ($term !== '') $q->where(function($q) use($term) { foreach(['name','business','email','city'] as $column) $q->orWhere($column,'like','%'.$term.'%'); });
        if ($status) $q->where('status',$status);
        return $q->latest('id')->paginate(20,['*'],'page',$this->page($request));
    }
    public function updateEnquiry(Request $request, int $id): array
    {
        $data=$request->validate(['status'=>['required',Rule::in(self::ENQUIRY_STATES)],'notes'=>'nullable|string|max:4000']);
        DB::transaction(function() use($id,$data,$request) { abort_unless(DB::table('central_enquiries')->where('id',$id)->exists(),404); DB::table('central_enquiries')->where('id',$id)->update($data+['updated_at'=>now()]); $this->audit($request,'enquiry.updated',$id); });
        return ['ok'=>true];
    }
    public function receipts(Request $request)
    {
        $q=DB::table('central_receipts as r')->join('central_clients as c','c.id','=','r.client_id');
        $id=$request->validate(['client_id'=>'nullable|integer|min:1'])['client_id']??null;
        if ($id) $q->where('r.client_id',$id);
        return $q->orderByDesc('r.received_on')->orderByDesc('r.id')->paginate(20,['r.*','c.name as client_name','c.code as client_code'],'page',$this->page($request));
    }
    public function createReceipt(Request $request)
    {
        $data=$request->validate(['client_id'=>'required|integer|exists:central_clients,id','kind'=>['required',Rule::in(['setup','maintenance','customization','other'])],'amount'=>'required|string|regex:/^\d{1,8}(\.\d{1,2})?$/','received_on'=>'required|date_format:Y-m-d|before_or_equal:today','reference'=>'nullable|string|max:120','notes'=>'nullable|string|max:1000']);
        $parts=explode('.',$data['amount']); $paise=(int)$parts[0]*100+(int)str_pad($parts[1]??'',2,'0');
        if ($paise<=0) throw ValidationException::withMessages(['amount'=>'Amount must be greater than zero.']);
        unset($data['amount']);
        $id=DB::transaction(function() use($data,$paise,$request) { $id=DB::table('central_receipts')->insertGetId($data+['amount_paise'=>$paise,'created_at'=>now(),'updated_at'=>now()]); $this->audit($request,'receipt.created',$id); return $id; });
        return response()->json(['id'=>$id],201);
    }
    public function voidReceipt(Request $request,int $id): array
    {
        DB::transaction(function() use($request,$id) { $changed=DB::table('central_receipts')->where('id',$id)->whereNull('voided_at')->update(['voided_at'=>now(),'updated_at'=>now()]); abort_unless($changed,409,'Receipt is already voided or does not exist.'); $this->audit($request,'receipt.voided',$id); });
        return ['ok'=>true];
    }
}
