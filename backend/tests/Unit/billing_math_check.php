<?php

require __DIR__.'/../../app/Services/BillingMath.php';

use App\Services\BillingMath;

$checks = [
    'rupees to paise' => BillingMath::paise('100.25') === 10025,
    'full December' => BillingMath::days('2026-12-01', null, '2026-12-01') === 31,
    'mid-month admission' => BillingMath::days('2026-12-16', null, '2026-12-01') === 16,
    'move out exclusive' => BillingMath::days('2026-12-01', '2026-12-16', '2026-12-01') === 15,
    'same day move out' => BillingMath::days('2026-12-16', '2026-12-16', '2026-12-01') === 0,
    'outside month' => BillingMath::days('2027-01-01', null, '2026-12-01') === 0,
    'prorated rent' => BillingMath::prorate(310000, 16, 31) === 160000,
    'screenshot proration' => BillingMath::prorate(200000, BillingMath::days('2026-12-08', null, '2026-12-01'), 31) === 154839,
    'leap month' => BillingMath::days('2028-02-01', null, '2028-02-01') === 29,
    'transfer no double day' => BillingMath::days('2026-12-01', '2026-12-16', '2026-12-01') + BillingMath::days('2026-12-16', null, '2026-12-01') === 31,
    'exact electricity total' => array_sum(BillingMath::split(10001, [1 => 15, 2 => 16, 3 => 31])) === 10001,
    'deterministic rounding' => BillingMath::split(101, [2 => 1, 1 => 1]) === [1 => 51, 2 => 50],
    'no occupancy' => BillingMath::split(100, []) === [],
];
foreach ($checks as $label => $passed) {
    echo ($passed ? 'PASS' : 'FAIL')." $label\n";
}
exit(in_array(false, $checks, true) ? 1 : 0);
