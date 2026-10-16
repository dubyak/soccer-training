# Vendored Supabase client

`supabase.js` is the browser build of `@supabase/supabase-js` 2.118.0.

The bytes come from `dist/umd/supabase.js` in that npm package. The published file starts with `var supabase=`. This copy uses `const supabase=` and ends with:

```js
export const createClient = supabase.createClient;
```

Regenerate it with:

```bash
npm pack @supabase/supabase-js@2.118.0
tar -xzf supabase-supabase-js-2.118.0.tgz
cp package/dist/umd/supabase.js public/vendor/supabase.js
```

Then change the opening `var supabase=` to `const supabase=` and append the `createClient` export above. Do not edit the bundle by hand.

`nginx.conf` caches `.js` for 7 days. That fits this file, because it changes only when the version changes. After a bump, a browser can keep the previous file until that cache expires.
