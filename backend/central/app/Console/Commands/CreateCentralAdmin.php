<?php
namespace App\Console\Commands;
use App\Models\CentralAdmin;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

final class CreateCentralAdmin extends Command
{
    protected $signature = 'pg:central-admin {email} {--name=Administrator} {--reset : Reset an existing account password}';
    protected $description = 'Provision a central administrator using an interactive hidden password';
    public function handle(): int
    {
        if (config('central.mode') !== 'central') return self::FAILURE;
        $email = strtolower(trim((string) $this->argument('email')));
        $name = trim((string) $this->option('name'));
        $password = $this->secret('Password (at least 12 characters, at most 72 bytes)');
        if (!is_string($password) || strlen($password) > 72 || $password !== $this->secret('Confirm password') || Validator::make(compact('email','name','password'), ['email'=>'required|email:rfc|max:255','name'=>'required|max:120','password'=>'required|string|min:12'])->fails()) {
            $this->error('Invalid details or passwords do not match.'); return self::FAILURE;
        }
        $admin = CentralAdmin::where('email',$email)->first();
        if ($admin && !$this->option('reset')) { $this->error('Account exists. Use --reset to change its password.'); return self::FAILURE; }
        if ($admin) {
            $admin->update(['password'=>Hash::make($password)]);
            \Illuminate\Support\Facades\DB::table('sessions')->where('user_id',$admin->id)->delete();
        } else CentralAdmin::create(['name'=>$name,'email'=>$email,'password'=>Hash::make($password)]);
        $this->info('Administrator provisioned.'); return self::SUCCESS;
    }
}
