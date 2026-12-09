<?php

namespace App\Services;

use DateTimeImmutable;

final class BillingMath
{
    public static function paise(string|int|float $amount): int
    {
        return (int) round((float) $amount * 100, 0, PHP_ROUND_HALF_UP);
    }

    public static function days(string $start, ?string $end, string $month): int
    {
        $first = new DateTimeImmutable($month);
        $next = $first->modify('first day of next month');
        $from = max(new DateTimeImmutable($start), $first);
        $until = min($end ? new DateTimeImmutable($end) : $next, $next);

        return $until > $from ? (int) $from->diff($until)->days : 0;
    }

    public static function prorate(int $rent, int $days, int $monthDays): int
    {
        return intdiv($rent * $days * 2 + $monthDays, $monthDays * 2);
    }

    /** Split exactly to the paise, with deterministic largest-remainder rounding. */
    public static function split(int $total, array $weights): array
    {
        $sum = array_sum($weights);
        if ($sum <= 0) {
            return [];
        }

        ksort($weights);
        $shares = [];
        $remainders = [];
        foreach ($weights as $id => $days) {
            $shares[$id] = intdiv($total * $days, $sum);
            $remainders[$id] = ($total * $days) % $sum;
        }
        arsort($remainders, SORT_NUMERIC);
        $left = $total - array_sum($shares);
        foreach (array_keys($remainders) as $id) {
            if ($left-- <= 0) {
                break;
            }
            $shares[$id]++;
        }

        return $shares;
    }
}
