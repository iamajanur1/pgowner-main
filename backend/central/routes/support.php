<?php
use App\Http\Controllers\InstallationController;
use App\Http\Controllers\SupportAdminController;
use Illuminate\Support\Facades\Route;
Route::post('/api/central/installations/sync',[InstallationController::class,'sync'])->withoutMiddleware([\Illuminate\Session\Middleware\StartSession::class,\Illuminate\View\Middleware\ShareErrorsFromSession::class, \Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class])->middleware('throttle:120,1');
Route::prefix('api/central/admin/support')->middleware(['auth:web','throttle:120,1'])->controller(SupportAdminController::class)->group(function(){
    Route::get('/summary','summary'); Route::get('/installations','installations');
    Route::post('/installations/{id}/token','token')->whereNumber('id'); Route::post('/installations/{id}/revoke','revoke')->whereNumber('id');
    Route::get('/tickets','tickets'); Route::get('/tickets/{id}','detail')->whereNumber('id'); Route::post('/tickets/{id}/read','read')->whereNumber('id'); Route::post('/tickets/{id}','update')->whereNumber('id');
    Route::get('/announcements','announcements'); Route::post('/announcements','publish');
});
