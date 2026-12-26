DEV SAIDUL MM HELPER — SUPABASE + CLOUDINARY + OPENROUTER

PROJECT FILES
- index.html
- style.css
- script.js
- config.js (browser-side public configuration)
- api/generate.js
- api/upload.js
- package.json
- .env.example

CLOUD STORAGE SETUP (একবারই করতে হবে)
1) config.js খুলুন।
2) SUPABASE_PUBLISHABLE_KEY-এর জায়গায় Supabase Dashboard > Project Settings > API Keys থেকে Publishable key (অথবা legacy anon public key) বসান।
3) SUPABASE_URL, CLOUDINARY_CLOUD_NAME এবং CLOUDINARY_UPLOAD_PRESET আগে থেকেই project-এর জন্য বসানো আছে।
4) ফাইল Save করে Deploy করুন।

IMPORTANT SECURITY
- Supabase Publishable/anon key browser-এ ব্যবহার করার জন্যই তৈরি; RLS policy অবশ্যই চালু রাখুন।
- কখনো service_role key, database password, Cloudinary API Secret বা OpenRouter API key config.js-এ রাখবেন না।
- OpenRouter API key শুধু Vercel Environment Variables-এ OPENROUTER_API_KEY নামে রাখবেন।
- Cloudinary unsigned preset public upload অনুমতি দেয়; Cloudinary preset-এ প্রয়োজনীয় file format/size restriction রাখুন।

LOGIN & FILE SYNC
- Website-এর Cloud Account অংশে Supabase Auth user-এর email/password দিয়ে Login করুন।
- Login করার পর ছবি ও ডকুমেন্ট Cloudinary-তে upload হয় এবং metadata Supabase-এর public.files table-এ সংরক্ষিত হয়।
- Supabase RLS policy user_id = auth.uid() দিয়ে প্রত্যেক user-এর metadata আলাদা রাখে।
- অন্য ডিভাইসে একই account দিয়ে Login করলে ওই account-এর file list দেখা যাবে।
- Prompt setting এখনও browser-এর IndexedDB-তে থাকে; এটি device-to-device sync হয় না।
- Website থেকে কোনো file record delete করলে Supabase list থেকে record মুছে যায়; Cloudinary asset নিজে থেকে delete হয় না। প্রয়োজন হলে Cloudinary Media Library থেকে asset delete করুন।

VERCEL / OPENROUTER
1) GitHub-এ project upload করে Vercel-এ Import করুন।
2) Vercel Storage-এ Blob Store connect করুন (AI processing-এর temporary uploads-এর জন্য)।
3) Vercel Environment Variables-এ OPENROUTER_API_KEY যোগ করুন।
4) BLOB_READ_WRITE_TOKEN Blob Store connect করলে Vercel যোগ করে।
5) Deploy / Redeploy করুন।

LOCAL TEST
1) npm install
2) Vercel CLI install/login করে `npx vercel dev` চালান।
3) Vercel Blob store connect করুন এবং OPENROUTER_API_KEY ও BLOB_READ_WRITE_TOKEN দিন।

LIMITATIONS
- Storage ও AI usage provider plan, quota, file-size এবং model limits-এর অধীন।
- Cloudinary unsigned upload preset public; sensitive/private documents upload করবেন না।
- Prompt text এখনো local browser storage-এ থাকে।
