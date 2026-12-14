<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class PwaManifestTest extends TestCase
{
    use RefreshDatabase;

    public function test_manifest_launches_from_the_root_in_standalone_mode(): void
    {
        $response = $this->get('/manifest.webmanifest');
        $response->assertOk()
            ->assertHeader('Content-Type', 'application/manifest+json')
            ->assertJsonPath('id', '/')
            ->assertJsonPath('start_url', '/')
            ->assertJsonPath('scope', '/')
            ->assertJsonPath('display', 'standalone')
            ->assertJsonPath('name', 'PG Owner')
            ->assertJsonPath('short_name', 'PG Owner')
            ->assertJsonPath('prefer_related_applications', false);

        $response->assertJsonCount(3, 'icons');
        DB::table('business_settings')->where('id', 1)->update([
            'name' => 'A different PG', 'accent' => '#123456', 'logo_path' => '/branding/logos/test.png',
        ]);
        $this->get('/manifest.webmanifest')->assertOk()->assertExactJson($response->json());
        $this->getJson('/api/branding')->assertOk()->assertJsonPath('name', 'A different PG');

        foreach ($response->json('icons') as $icon) {
            $path = public_path(ltrim($icon['src'], '/'));
            $this->assertFileExists($path);
            [$width, $height] = getimagesize($path);
            $this->assertSame("{$width}x{$height}", $icon['sizes']);
        }
    }

    public function test_owner_and_tenant_sign_in_without_a_business_code(): void
    {
        User::create(['name' => 'Demo Owner', 'email' => 'owner@example.test',
            'password' => Hash::make('test-password-123'), 'role' => 'owner']);
        User::create(['name' => 'Demo Tenant', 'phone' => '0000000001',
            'password' => Hash::make('5729'), 'role' => 'tenant']);

        $this->postJson('/api/login', ['mode' => 'staff', 'identifier' => 'owner@example.test',
            'secret' => 'test-password-123'])->assertOk()->assertJsonPath('user.role', 'owner');
        $this->postJson('/api/logout')->assertOk();
        $this->postJson('/api/login', ['mode' => 'tenant', 'identifier' => '0000000001',
            'secret' => '5729'])->assertOk()->assertJsonPath('user.role', 'tenant');
        $this->getJson('/api/me')->assertOk()->assertJsonPath('role', 'tenant');
        $this->getJson('/api/workspace')->assertForbidden();
    }
}
