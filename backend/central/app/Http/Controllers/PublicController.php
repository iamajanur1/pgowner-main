<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class PublicController
{
    public function settings(): array { return ['demo_url'=>config('central.demo_url') ?: null,'public_url'=>config('central.public_url')]; }
    public function enquiry(Request $request)
    {
        $data = $request->validate([
            'name'=>'required|string|max:120','business'=>'required|string|max:150','email'=>'nullable|required_without:phone|email:rfc|max:255','phone'=>'nullable|required_without:email|string|max:30|regex:/^[+0-9() .-]{7,30}$/','city'=>'nullable|string|max:120','message'=>'required|string|max:2000','consent'=>'accepted','website'=>'nullable|string|max:0',
        ]);
        unset($data['consent'],$data['website']);
        DB::table('central_enquiries')->insert($data+['status'=>'new','created_at'=>now(),'updated_at'=>now()]);
        return response()->json(['message'=>'Enquiry received. We will contact you using the details provided.'],201);
    }
    public function find(Request $request): array
    {
        $data = $request->validate(['code'=>'required|string|max:24']);
        $client = DB::table('central_clients')->where('code',strtoupper(trim($data['code'])))->where('status','active')->where('directory_enabled',true)->first(['name','slug']);
        abort_unless($client,404,'No published business found for this code. Ask your PG owner for the login link.');
        return ['name'=>$client->name,'url'=>'https://'.$client->slug.'.'.config('central.client_domain')];
    }
}
