<?php

use App\Http\Controllers\FinanceController;
use App\Http\Controllers\Portal;
use App\Http\Controllers\ResidentProfileController;
use App\Http\Controllers\ProductionController;
use App\Http\Controllers\OperationsController;
use App\Http\Controllers\BusinessController;
use App\Http\Controllers\CheckinController;
use App\Http\Middleware\PrivateApi;
use Illuminate\Support\Facades\Route;

Route::prefix('api')->middleware(PrivateApi::class)->group(function () {
    Route::get('/check-in/{token}', [CheckinController::class, 'form'])->where('token', '[A-Za-z0-9]{64}')->middleware('throttle:30,1');
    Route::post('/check-in/{token}', [CheckinController::class, 'submit'])->where('token', '[A-Za-z0-9]{64}')->middleware('throttle:10,1');
    Route::get('/listing', [BusinessController::class, 'publicListing']);
    Route::get('/listing/photo/{id}', [BusinessController::class, 'photo'])->whereNumber('id');
    Route::post('/listing/enquiry', [BusinessController::class, 'enquiry'])->middleware('throttle:5,1');
    Route::get('/branding', [Portal::class, 'publicSettings']);
    Route::get('/csrf', [Portal::class, 'csrf']);
    Route::post('/login', [Portal::class, 'login'])->middleware('throttle:60,1');
    Route::post('/logout', [Portal::class, 'logout']);

    Route::middleware(['auth:web', \App\Http\Middleware\ActiveAccount::class])->group(function () {
        require __DIR__.'/software-support.php';
        require __DIR__.'/updates.php';
        Route::get('/tenant/profile', [ResidentProfileController::class, 'show']);
        Route::put('/tenant/profile', [ResidentProfileController::class, 'update']);
        Route::post('/tenant/profile/document', [ResidentProfileController::class, 'upload'])->middleware('throttle:15,1');
        Route::get('/tenant/profile/document/{kind}', [ResidentProfileController::class, 'download']);
        Route::get('/tenants/{id}/profile', [ResidentProfileController::class, 'show'])->whereNumber('id');
        Route::put('/tenants/{id}/profile', [ResidentProfileController::class, 'update'])->whereNumber('id');
        Route::post('/tenants/{id}/profile/document', [ResidentProfileController::class, 'upload'])->whereNumber('id')->middleware('throttle:15,1');
        Route::get('/tenants/{id}/profile/document/{kind}', [ResidentProfileController::class, 'ownerDownload'])->whereNumber('id');
        Route::patch('/tenants/{id}/profile/document/{kind}', [ResidentProfileController::class, 'review'])->whereNumber('id');
        Route::post('/properties/bulk-beds', [ProductionController::class, 'bulkBeds']);
        Route::get('/profile-attention', [ProductionController::class, 'attention']);
        Route::get('/me', [Portal::class, 'me']);
        Route::post('/pin', [Portal::class, 'changePin']);
        Route::get('/workspace', [Portal::class, 'workspace']);
        Route::get('/tenant/home', [Portal::class, 'tenantHome']);
        Route::post('/properties/{kind}', [Portal::class, 'property']);
        Route::match(['put', 'delete'], '/properties/{kind}/{id}', [Portal::class, 'property'])->whereNumber('id');
        Route::post('/tenants', [Portal::class, 'addTenant']);
        Route::put('/tenants/{id}', [Portal::class, 'editTenant'])->whereNumber('id');
        Route::post('/tenants/{id}/transfer', [Portal::class, 'transfer'])->whereNumber('id');
        Route::get('/tenants/{id}/history', [Portal::class, 'history'])->whereNumber('id');
        Route::post('/tenants/{id}/reset-pin', [Portal::class, 'resetPin'])->whereNumber('id');
        Route::post('/staff', [Portal::class, 'addStaff']);
        Route::patch('/staff/{id}', [Portal::class, 'staffStatus'])->whereNumber('id');
        Route::put('/settings', [Portal::class, 'saveSettings']);
        Route::post('/settings/logo', [Portal::class, 'logo']);

        Route::prefix('checkins')->controller(CheckinController::class)->group(function () {
            Route::post('/links', 'createLink');
            Route::get('/submissions', 'submissions');
            Route::get('/submissions/{id}/document/{kind}', 'document')->whereNumber('id');
            Route::delete('/submissions/{id}/documents', 'purgeDocuments')->whereNumber('id');
        });

        Route::prefix('business')->controller(BusinessController::class)->group(function () {
            Route::get('/report', 'report');
            Route::post('/expenses', 'expense');
            Route::get('/listing', 'listing');
            Route::put('/listing', 'updateListing');
            Route::post('/listing/photos', 'addPhoto');
            Route::delete('/listing/photos/{id}', 'deletePhoto')->whereNumber('id');
            Route::get('/enquiries', 'enquiries');
            Route::patch('/enquiries/{id}', 'updateEnquiry')->whereNumber('id');
            Route::get('/attention', 'attention');
        });

        Route::prefix('operations')->controller(OperationsController::class)->group(function () {
            Route::get('/complaints', 'complaints');
            Route::post('/complaints', 'raise')->middleware('throttle:20,1');
            Route::patch('/complaints/{id}', 'updateComplaint')->whereNumber('id');
            Route::get('/complaints/{id}/history', 'complaintHistory')->whereNumber('id');
            Route::get('/complaints/{id}/photo', 'complaintPhoto')->whereNumber('id');
            Route::get('/charges', 'charges');
            Route::post('/charges', 'scheduleCharge');
            Route::delete('/charges/{id}', 'cancelCharge')->whereNumber('id');
            Route::get('/notices', 'notices');
            Route::post('/notices', 'publishNotice');
            Route::get('/meals', 'meals');
            Route::put('/menu', 'saveMenu');
            Route::post('/meal-skip', 'skipMeal');
            Route::get('/moveout', 'moveoutNotices');
            Route::post('/moveout', 'giveNotice');
            Route::patch('/moveout/{id}', 'reviewNotice')->whereNumber('id');
        });

        Route::prefix('finance')->controller(FinanceController::class)->group(function () {
            Route::get('/invoices', 'index');
            Route::get('/my-invoices', 'tenantIndex');
            Route::post('/deposit-submit', 'submitDeposit');
            Route::post('/deposit-payments/{id}/review', 'reviewDeposit')->whereNumber('id');
            Route::post('/generate', 'generate');
            Route::put('/settings', 'settings');
            Route::post('/invoices/{id}/extra', 'extra')->whereNumber('id');
            Route::post('/invoices/{id}/payments', 'record')->whereNumber('id');
            Route::post('/invoices/{id}/submit', 'submit')->whereNumber('id');
            Route::post('/payments/{id}/review', 'review')->whereNumber('id');
            Route::post('/payments/{id}/reverse', 'reverse')->whereNumber('id');
            Route::get('/tenants/{id}/deposits', 'deposits')->whereNumber('id');
            Route::post('/tenants/{id}/deposits', 'deposit')->whereNumber('id');
            Route::post('/tenants/{id}/checkout', 'checkout')->whereNumber('id');
            Route::post('/electricity', 'electricity');
        });
    });

    Route::any('/{unknown}', fn () => response()->json(['message' => 'Not found.'], 404))->where('unknown', '.*');
});

Route::get('/manifest.webmanifest', [ProductionController::class, 'manifest']);
Route::get('/{path?}', function () {
    $file = public_path('app/index.html');
    abort_unless(is_file($file), 503, 'Frontend not built. Run npm run build and deploy frontend/dist to backend/public/app.');
    return response()->file($file, ['Cache-Control' => 'no-cache']);
})->where('path', '^(?!api(?:/|$)|app(?:/|$)|branding(?:/|$)).*');
