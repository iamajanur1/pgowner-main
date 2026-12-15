<?php
namespace App\Services;

use InvalidArgumentException;

/** Signed recipients are a ceiling. Publishing may narrow, never expand them. */
final class ReleaseAudience
{
    public static function signed(object $release): array
    {
        return json_decode($release->signed_audience ?? $release->audience, true, 32, JSON_THROW_ON_ERROR);
    }

    public static function allows(array $signed, string $code): bool
    {
        return $signed === ['*'] || in_array($code, $signed, true);
    }

    public static function resolve(array $signed, ?string $scope, array $requested, array $previous, string $category): array
    {
        if ($scope === null) {
            $result = $previous; // compatibility with previously saved drafts
        } elseif ($scope === 'all') {
            if ($requested) throw new InvalidArgumentException('Global scope cannot include an explicit recipient list.');
            $result = ['*'];
        } elseif (in_array($scope, ['exclusive','selected','pilot'], true)) {
            if (($scope === 'exclusive' && count($requested) !== 1) || ($scope === 'selected' && count($requested) < 2)) {
                throw new InvalidArgumentException('Select the required number of businesses.');
            }
            if (in_array("*", $requested, true)) throw new InvalidArgumentException("Explicit recipients cannot include a wildcard.");
            $result = $requested;
        } else {
            throw new InvalidArgumentException('Unknown distribution scope.');
        }
        if (!$result || count($result) > 5000 || count(array_unique($result)) !== count($result)) {
            throw new InvalidArgumentException('Select at least one unique business.');
        }
        if ($result === ['*'] && $signed !== ['*']) throw new InvalidArgumentException('This package is not signed for a global release.');
        if (($category === 'pilot' || $scope === 'pilot') && ($signed === ['*'] || $result === ['*'])) {
            throw new InvalidArgumentException('Pilot releases require a package signed for specific businesses.');
        }
        if ($category === 'pilot' && $scope !== null && $scope !== 'pilot') throw new InvalidArgumentException('Use pilot distribution for this release.');
        if ($result !== ['*']) {
            foreach ($result as $code) {
                if (!is_string($code) || !preg_match('/^PG-[A-Z0-9]{10}$/D', $code) || !self::allows($signed, $code)) {
                    throw new InvalidArgumentException('A selected business is outside the signed recipient list.');
                }
            }
        }
        return array_values($result);
    }
}
