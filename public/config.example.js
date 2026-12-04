// Copy this file over public/config.js and fill in your own values.

// Supabase project used for player accounts, teams and the leaderboard.
// Find both values under Project Settings > API. The anon key is meant to be
// public, but it should still be your own project's key. Never put a
// service-role key here.
export const supabasePublic = {
  url: "https://YOUR-PROJECT-REF.supabase.co",
  anonKey: "YOUR-ANON-KEY",
};

// Where drill videos are served from. Files are requested as
// `${baseUrl}/<clip name>.mp4`, for example
// "https://videos.example.com/drills/FreestyleBox.mp4".
// Leave empty to show a placeholder instead of a video.
export const videos = {
  baseUrl: "",
};
