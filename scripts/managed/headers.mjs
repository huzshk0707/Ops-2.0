export function staffHeaders(path, set) {
  set('Cache-Control', 'no-store');
  set('Referrer-Policy', 'no-referrer');
  set('X-Content-Type-Options', 'nosniff');
  set('Cross-Origin-Resource-Policy', 'same-origin');
  const pdfRenderer = path === '/operations/leases.html' || path.startsWith('/operations/vendor/lease-pdf/');
  set(
    'Content-Security-Policy',
    "default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'" +
      (pdfRenderer ? " 'wasm-unsafe-eval'; worker-src 'self'" : "; worker-src 'none'") +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
  );
}
