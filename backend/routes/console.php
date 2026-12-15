<?php

use App\Services\Billing;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('pg:bill {month?}', function (Billing $billing) {
    $month = $this->argument('month') ?? now()->format('Y-m');
    if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D', $month) || $month > now()->format('Y-m')) {
        $this->error('Use a valid current or past month (YYYY-MM).');
        return 1;
    }
    $count = $billing->generate($month.'-01');
    $billing->assessLateFees();
    $this->info("Processed $count resident bills.");
    return 0;
})->purpose('Generate monthly rent bills and assess overdue charges');

Schedule::command('pg:bill')->dailyAt('00:10')->timezone('Asia/Kolkata')->withoutOverlapping();

if (config('pg.backup_enabled')) {
    Schedule::command('pg:backup')->dailyAt('02:30')->timezone('Asia/Kolkata')->withoutOverlapping();
}

// Support synchronization and lightweight heartbeat (client installations only).
Schedule::command('pg:support-sync')->everyFifteenMinutes()->withoutOverlapping(3);

require __DIR__.'/update-console.php';
