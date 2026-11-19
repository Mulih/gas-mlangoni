// Centralized so a network change only means updating one file, not
// hunting through every screen that calls fetch. same IP as we used 
// testing the health-check screen - update this if your network
// changes.
// Points at the ngrok tunnel: a fixed public address that works on any Wi-Fi or
// mobile data, so the LAN IP doesn't need changing per network.
// Fallback for local-only use: "http://<laptop IP>:3000" (ipconfig getifaddr en0).
export const API_BASE_URL = "https://county-ovary-outer.ngrok-free.dev";