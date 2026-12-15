<?php
use App\Http\Controllers\UpdateRegistryController as Updates;
use Illuminate\Support\Facades\Route;
Route::prefix('api/central/admin/updates')->middleware(['auth:web','throttle:60,1'])->controller(Updates::class)->group(function(){
 Route::get('/','index'); Route::get('/release/{id}/audience','audience')->whereNumber('id');
 Route::get('/catalogue','catalogue'); Route::post('/catalogue','createCatalogue'); Route::post('/release/preview','preview'); Route::post('/release','upload'); Route::post('/release/{id}/status','releaseStatus')->whereNumber('id');
 Route::get('/businesses','businesses');Route::post('/business/{id}/lifecycle','lifecycle')->whereNumber('id');Route::get('/business/{id}/export','export')->whereNumber('id');
 Route::post('/business/{id}/feature','feature')->whereNumber('id');
});
Route::prefix('api/central/installations/updates')->withoutMiddleware([\Illuminate\Session\Middleware\StartSession::class,\Illuminate\View\Middleware\ShareErrorsFromSession::class,\Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class])->middleware('throttle:60,1')->controller(Updates::class)->group(function(){
 Route::post('/check','check');Route::post('/download/{id}','download')->whereNumber('id');
});
