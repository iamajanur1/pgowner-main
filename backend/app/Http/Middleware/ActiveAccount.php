<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ActiveAccount
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        abort_unless($user && $user->active, 403);
        // Profile completion is optional for access. Only the existing initial PIN change is mandatory.
        if ($user->role === 'tenant' && $user->must_change_pin && !$request->is('api/me', 'api/pin')) {
            abort(403, 'Change your temporary PIN first.');
        }
        return $next($request);
    }
}
