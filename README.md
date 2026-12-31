# LinkedIn Lite (static web app + Supabase)

A static website (HTML, CSS, JavaScript) that talks directly to a Supabase backend (PostgreSQL database, login, and security rules). It runs on GitHub Pages, so you can test it online from a GitHub link.

This version replaces the PHP backend from the earlier project, because GitHub Pages can only serve static files.

## Setup (about 15 minutes)

### 1. Create the Supabase project
1. Go to supabase.com, create a project, and wait for it to finish setting up.
2. Open **SQL Editor > New query**, paste the whole of `supabase/schema.sql`, and click **Run**. You should see "Success".
3. Turn off email confirmation for testing: **Authentication > Sign In / Providers > Email**, and disable **Confirm email**. Turn it back on before you launch to real users.
4. Copy your **Project URL** and **anon (publishable) key** from **Project Settings > API**.

### 2. Add your keys
Open `assets/js/config.js` and paste the two values. The anon key is safe to be public, because the security rules in `schema.sql` control what it can access. Never use the `service_role` key here.

### 3. Put it on GitHub Pages
1. Create a GitHub repository and upload these files (the folder contents, not the folder itself).
2. Go to **Settings > Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
3. After about a minute, your app opens at `https://YOUR-USERNAME.github.io/YOUR-REPO/`.

On the free GitHub plan, Pages needs a public repository. That's fine here, because the only key in the code is the public anon key.

### 4. Test
1. Open the GitHub link in your phone or desktop browser.
2. Sign up with a **candidate** account and another with an **employer** account (use two different emails).
3. As the employer: post a job with required skills, such as `HTML,CSS,JavaScript`.
4. As the candidate: add matching skills to your profile, then check the job's match %, apply, and open the employer's applicant list.
5. Connect the two accounts, accept the request, and send messages.

## Features to test
- **Auth:** sign up with a role, log in, log out
- **Profile:** headline, location, bio, skills, open-to-work toggle, experience (add and delete)
- **Jobs:** search, filter by type, sort by best match, employers post jobs, candidates apply once
- **Network:** connect, accept, and view other profiles
- **Messages:** chat only with accepted connections (checks every 3 seconds)

## Security model (why it's safe to put the anon key in the browser)
- Row Level Security is on for every table, so each query only returns or changes rows the user is allowed to.
- Candidates can apply only to open jobs, and employers can post only if their profile role is `employer`.
- Messages can be sent only between accepted connections, and that check happens in the database, not just in the browser.
- Passwords are handled by Supabase Auth and never stored in your tables.

## Files
```
linkedin-lite-web/
├── index.html              # Single page app shell (loads Supabase and the app)
├── assets/
│   ├── css/style.css       # All styles
│   └── js/
│       ├── config.js       # Your Supabase URL and anon key
│       └── app.js          # Screens, routing, and Supabase calls
├── supabase/
│   └── schema.sql          # Tables, profile trigger, and security policies
└── README.md
```

## Notes
- There is no PWA install yet (no manifest or service worker). We add that after testing, to avoid cached old versions while you're still changing things.
- There is no demo data, because Supabase users must be created through sign-up. Sign up test accounts first.
- Chat checks for new messages every 3 seconds. Supabase Realtime can replace this later.
- When you change `schema.sql` after running it, run the changed parts again in the SQL Editor. Each `drop policy` line is repeated, so re-running the file is safe.
