# API Configuration Guide

All keys go into `video-studio/backend/.env`. **Never commit that file or paste keys into chat or issues.** OAuth access tokens are stored encrypted in the database.

Each platform needs a *redirect URI*. The app shows the exact value on the **Publishing Manager** page. It is:

```
{VS_PUBLIC_BASE_URL}/api/publish/oauth/{platform}/callback
```

For a local install that is, for example, `http://localhost:8000/api/publish/oauth/youtube/callback`. Facebook and TikTok require **HTTPS** redirect URIs for live apps, so for those deploy behind HTTPS ([DEPLOYMENT.md](DEPLOYMENT.md)) and set `VS_PUBLIC_BASE_URL=https://your-domain`.

## Claude (AI content writer, translation, proofreading) — optional

1. Create an API key at https://console.anthropic.com.
2. Set `ANTHROPIC_API_KEY=...` in `.env`.
3. The default model is `claude-opus-5-5`. You can change it with `VS_ANTHROPIC_MODEL`.

Without a key, the content writer uses built-in Bengali, Hindi and English templates, and translation is disabled; the app says so on screen.

## YouTube (YouTube Data API v3)

1. Open https://console.cloud.google.com and create a project.
2. **APIs & Services → Library → YouTube Data API v3 → Enable**.
3. **OAuth consent screen**: External. Add your Google account as a *test user* while the app is unverified.
4. Add the scopes `youtube.upload` and `youtube.readonly`.
5. **Credentials → Create credentials → OAuth client ID → Web application**, and add the redirect URI shown in the app.
6. Put the values in `.env`: `GOOGLE_CLIENT_ID=…` and `GOOGLE_CLIENT_SECRET=…`.
7. Restart, then **Publishing Manager → YouTube → Connect**.

Limits to know:
- Uploads cost 1,600 of the default 10,000 daily quota units, which is about 6 uploads per day. Request more quota from Google if needed.
- Videos uploaded by unverified API projects are locked to private until Google audits the project. Scheduled videos are uploaded as private and published by YouTube at the chosen time.
- Custom thumbnails need a channel verified by phone.

## Facebook Pages & Instagram (Meta Graph API)

1. Go to https://developers.facebook.com → **My Apps → Create app**, type **Business**.
2. Add the **Facebook Login for Business** product, and add the redirect URIs for `facebook` and `instagram` shown in the app.
3. Permissions used: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `publish_video`, `instagram_basic`, `instagram_content_publish`, `business_management`.
4. Instagram must be a **Professional (Business or Creator) account linked to your Facebook Page**.
5. Put the values in `.env`: `META_APP_ID=…` and `META_APP_SECRET=…`.
6. While the app is in *Development mode*, only app admins, developers and testers can connect. To let others use it, complete Meta App Review for the permissions above.

Scheduling: Facebook schedules natively. Instagram has no API scheduling, so the app's scheduler uploads at the chosen time and the server must be running then.

## TikTok (Content Posting API)

1. Go to https://developers.tiktok.com → **Manage apps → Connect an app**.
2. Add the **Login Kit** and **Content Posting API** products. Enable **Direct Post**.
3. Scopes: `user.info.basic`, `video.upload`, `video.publish`. Add the redirect URI shown in the app.
4. Put the values in `.env`: `TIKTOK_CLIENT_KEY=…` and `TIKTOK_CLIENT_SECRET=…`.

Until TikTok audits your app, posts can only be **private (SELF_ONLY)**. The app reads the allowed privacy levels from TikTok and never tries to bypass that.

## Security notes

- Connected accounts can be disconnected at any time. Revoke access on the platform side too if a device is lost.
- Publishing always requires an explicit confirmation in the UI; the API rejects requests without `confirm=true`.
- Every upload attempt, failure and retry is kept in the post history.
