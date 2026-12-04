// Runtime settings. Copy values from config.example.js and fill in your own.
// Without a Supabase project the app still works as a guest on this device.
export const supabasePublic = {
  url: "https://YOUR-PROJECT-REF.supabase.co",
  anonKey: "YOUR-ANON-KEY",
};

// Optional. Point baseUrl at a folder that serves <clip name>.mp4 files
// (for example a storage bucket). Leave empty to show a placeholder.
export const videos = {
  baseUrl: "",
};
