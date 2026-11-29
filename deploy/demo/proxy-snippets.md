# ربط النسخة التجريبية بخادم ويب موجود

إذا المنفذين 80/443 ماسكهم خادم ويب ثاني (مثلاً اللي بيشغّل `app.kigofi.com`)، شغّل النسخة التجريبية بدون
`--proxy`. الخدمات بتسمع على `127.0.0.1` فقط، وخادم الويب الموجود بيحوّل إلها:

| الدومين | المنفذ المحلي |
|---|---|
| `be3li-api.kigofi.com` | `127.0.0.1:4200` |
| `be3li-web.kigofi.com` | `127.0.0.1:4201` |
| `be3li-admin.kigofi.com` | `127.0.0.1:4202` |
| `be3li-app.kigofi.com` | `127.0.0.1:4203` |
| `be3li-courier.kigofi.com` | `127.0.0.1:4204` |

ترويسة السماح بالـ iframe (`Content-Security-Policy: frame-ancestors …`) بتطلع من الواجهات نفسها.
**لا تضيف** `X-Frame-Options` على هالدومينات بخادم الويب، وإذا كان مضاف بشكل عام احذفه إلها.

## Caddy

```
be3li-api.kigofi.com     { reverse_proxy 127.0.0.1:4200 }
be3li-web.kigofi.com     { reverse_proxy 127.0.0.1:4201 }
be3li-admin.kigofi.com   { reverse_proxy 127.0.0.1:4202 }
be3li-app.kigofi.com     { reverse_proxy 127.0.0.1:4203 }
be3li-courier.kigofi.com { reverse_proxy 127.0.0.1:4204 }
```

## nginx

بلوك لكل دومين بنفس الشكل (غيّر الاسم والمنفذ)، والشهادة من certbot:

```nginx
server {
    listen 443 ssl http2;
    server_name be3li-api.kigofi.com;
    # ssl_certificate / ssl_certificate_key من certbot
    client_max_body_size 100m;            # رفع صور وفيديوهات الريلز

    location / {
        proxy_pass http://127.0.0.1:4200;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # المزادات المباشرة (WebSocket) على الخادم
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

## إذا نسخة الإنتاج من بيعلي (deploy/) على نفس الخادم

Caddy تبع الإنتاج ماسك المنفذين 80/443 من داخل Docker، وما بيوصل لمنافذ `127.0.0.1` تبع النسخة التجريبية.
الأسهل: النسخة التجريبية على خادم ثاني، أو خادم ويب واحد على الخادم نفسه (مش داخل Docker) قدّام الاثنين.
