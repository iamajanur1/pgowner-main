<?php
return [
    'mode' => env('PG_DEPLOYMENT_MODE', 'disabled'),
    'public_host' => env('CENTRAL_PUBLIC_HOST', 'localhost'),
    'admin_host' => env('CENTRAL_ADMIN_HOST', 'localhost'),
    'client_domain' => env('CENTRAL_CLIENT_DOMAIN', 'pgowner.in'),
    'public_url' => env('CENTRAL_PUBLIC_URL', 'http://localhost:8002'),
    'installation_api_url' => env('CENTRAL_INSTALLATION_API_URL', 'http://localhost:8002/api/central/installations'),
    'support_version' => env('CENTRAL_CURRENT_VERSION', '0.5.0'),
    'demo_url' => env('CENTRAL_DEMO_URL', ''),
];
