/* ==========================================================================
   RED ZONE — configuration.
   The public anon key only. Row-level security in the database decides what
   any request may do; there is no service key anywhere in this site.
   ========================================================================== */
window.RZ_CONFIG = {
  supabaseUrl: 'https://cezxlxajztkqvpsagsax.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNlenhseGFqenRrcXZwc2Fnc2F4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNjgwODAsImV4cCI6MjExMjk0NDA4MH0.IeQtmY0rQNz82aDL0NEn_8KaFF0GQMs432aP5PyvoHs',
  // shows the "preview build" marker while the database is not answering
  preview: false
};
