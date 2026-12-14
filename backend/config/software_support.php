<?php
return [
    'mode'=>env('PG_DEPLOYMENT_MODE','client'),
    'client_code'=>env('PG_CLIENT_ID',''),
    'api_url'=>env('PG_CENTRAL_API_URL',''),
    'token'=>env('PG_INSTALLATION_TOKEN',''),
    'version'=>env('PG_SOFTWARE_VERSION','0.5.0'),
];
