<?php
namespace App\Http\Middleware;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class CentralBoundary
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(config('central.mode') === 'central', 503, 'Central edition is not configured.');
        $public = strtolower((string) config('central.public_host'));
        $admin = strtolower((string) config('central.admin_host'));
        $host = strtolower($request->getHost());
        // Only local/test installations may serve both roles on a single hostname.
        abort_if($public === $admin && !app()->environment('local', 'testing'), 503, 'Configure separate central hostnames.');
        abort_unless(in_array($host, [$public, $admin], true), 404);
        $adminPath = $request->is('admin', 'admin/*', 'api/central/admin', 'api/central/admin/*', 'api/central/installations/*');
        $publicPath = $request->is('api/central/public', 'api/central/public/*');
        abort_if($adminPath && $host !== $admin, 404);
        abort_if($publicPath && $host !== $public, 404);
        if ($host === $admin && $public !== $admin && $request->is('/')) {
            return redirect('/admin');
        }
        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store, private');
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('Referrer-Policy', 'no-referrer');
        if ($adminPath) $response->headers->set('X-Robots-Tag', 'noindex, nofollow');
        return $response;
    }
}
