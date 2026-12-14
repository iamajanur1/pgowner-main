<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

final class AuthController
{
    public function csrf(Request $request): array { return ['token'=>$request->session()->token()]; }
    public function login(Request $request): array
    {
        $data = $request->validate(['email'=>'required|email:rfc|max:255','password'=>'required|string|max:72']);
        $email = strtolower(trim($data['email']));
        $key = 'central-login:'.hash('sha256',$email.'|'.$request->ip());
        if (RateLimiter::tooManyAttempts($key,5)) abort(429,'Too many attempts. Try again later.');
        if (strlen($data['password']) > 72 || !Auth::attempt(['email'=>$email,'password'=>$data['password']])) {
            RateLimiter::hit($key,120); throw ValidationException::withMessages(['email'=>'Invalid email or password.']);
        }
        RateLimiter::clear($key); $request->session()->regenerate();
        return $this->me($request);
    }
    public function me(Request $request): array { return ['id'=>$request->user()->id,'name'=>$request->user()->name,'email'=>$request->user()->email]; }
    public function logout(Request $request): array
    {
        Auth::logout(); $request->session()->invalidate(); $request->session()->regenerateToken(); return ['ok'=>true];
    }
}
