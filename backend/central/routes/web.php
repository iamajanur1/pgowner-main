<?php
use App\Http\Controllers\AuthController;
use App\Http\Controllers\PublicController;
use App\Http\Controllers\RegistryController;
use Illuminate\Support\Facades\Route;

Route::prefix('api/central/public')->group(function () {
    Route::get('/settings',[PublicController::class,'settings']);
    Route::get('/csrf',[AuthController::class,'csrf'])->middleware('throttle:60,1');
    Route::post('/enquiries',[PublicController::class,'enquiry'])->middleware('throttle:5,1');
    Route::post('/find',[PublicController::class,'find'])->middleware('throttle:20,1');
});
Route::prefix('api/central/admin')->group(function () {
    Route::get('/csrf',[AuthController::class,'csrf'])->middleware('throttle:120,1');
    Route::post('/login',[AuthController::class,'login'])->middleware('throttle:20,1');
    Route::middleware(['auth:web','throttle:120,1'])->group(function () {
        Route::get('/me',[AuthController::class,'me']);
        Route::post('/logout',[AuthController::class,'logout']);
        Route::get('/dashboard',[RegistryController::class,'dashboard']);
        Route::get('/clients',[RegistryController::class,'clients']);
        Route::post('/clients',[RegistryController::class,'saveClient']);
        Route::put('/clients/{id}',[RegistryController::class,'saveClient'])->whereNumber('id');
        Route::get('/enquiries',[RegistryController::class,'enquiries']);
        Route::patch('/enquiries/{id}',[RegistryController::class,'updateEnquiry'])->whereNumber('id');
        Route::get('/receipts',[RegistryController::class,'receipts']);
        Route::post('/receipts',[RegistryController::class,'createReceipt']);
        Route::post('/receipts/{id}/void',[RegistryController::class,'voidReceipt'])->whereNumber('id');
        Route::get('/settings',fn()=>['client_domain'=>config('central.client_domain'),'public_url'=>config('central.public_url')]);
    });
});
require __DIR__.'/support.php';
require __DIR__.'/updates.php';
$frontend = function () {
    $file=public_path('central-ui/index.html');
    abort_unless(is_file($file),503,'Build the central edition first.');
    return response()->file($file,['Cache-Control'=>'no-store']);
};
Route::get('/',$frontend);
Route::get('/admin/{path?}',$frontend)->where('path','.*');
