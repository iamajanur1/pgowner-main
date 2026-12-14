<?php
namespace App\Services;
use Illuminate\Validation\ValidationException;
final class SupportPayload {
    public const CATEGORIES = ['login','billing','tenants','pwa','performance','technical','feature','other'];
    public const PRIORITIES = ['normal','high','urgent'];
    public const STATES = ['open','in_review','in_progress','waiting_for_client','resolved','closed'];
    // Screenshots only: limit bytes and dimensions; no SVG/PDF/HTML or original filename.
    public static function image(?string $encoded): array {
        if ($encoded === null || $encoded === '') return ['image'=>null,'image_mime'=>null];
        $raw = strlen($encoded) <= 1398104 ? base64_decode($encoded,true) : false;
        $info = $raw !== false && strlen($raw) <= 1048576 ? @getimagesizefromstring($raw) : false;
        if (!$info || !in_array($info['mime'],['image/png','image/jpeg'],true) || $info[0] < 1 || $info[1] < 1 || $info[0] > 4096 || $info[1] > 4096) throw ValidationException::withMessages(['image'=>'Use a PNG or JPEG screenshot up to 1 MB and 4096 pixels per side.']);
        return ['image'=>base64_encode($raw),'image_mime'=>$info['mime']];
    }
}
