// fake values for tests only
process.env.JWT_SECRET = "test-secret";     // signs tokens during tests
process.env.GOOGLE_WEB_CLIENT_ID = "test-web-client"; // used to verify Google ID tokens during tests
process.env.ADMIN_API_KEY = "test-admin-key"; // used to verify admin API requests during tests
process.env.OTP_SECRET = "test-otp-secret"; // hashes SMS codes during tests
process.env.DARAJA_CALLBACK_SECRET = "test-callback-secret"; // the secret end of the M-Pesa callback URL during tests
process.env.ADMIN_EMAILS = "admin@gasmlangoni.co.ke"; // the only dashboard admin during tests
process.env.ADMIN_ORIGIN = "http://localhost:5173";   // the dashboard's address during tests
process.env.VENDOR_COMMISSION_PERCENT = "5";  // the payout split during tests
process.env.RIDER_COMMISSION_PERCENT = "10";
