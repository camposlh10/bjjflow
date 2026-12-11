/**
 * Video links people save in their library: which site they're from, and the embed page
 * that plays them inside the app.
 */
export type VideoProvider = 'youtube' | 'instagram' | 'facebook' | 'tiktok' | 'vimeo' | 'link';

const HOSTS: [VideoProvider, string[]][] = [
  ['youtube', ['youtube.com', 'youtu.be', 'youtube-nocookie.com']],
  ['instagram', ['instagram.com', 'instagr.am']],
  ['facebook', ['facebook.com', 'fb.watch', 'fb.com']],
  ['tiktok', ['tiktok.com']],
  ['vimeo', ['vimeo.com']],
];

export const PROVIDER_LABEL: Record<VideoProvider, string> = {
  youtube: 'YouTube',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  vimeo: 'Vimeo',
  link: 'Link',
};

export const PROVIDER_COLOR: Record<VideoProvider, string> = {
  youtube: '#FF0033',
  instagram: '#E1306C',
  facebook: '#1877F2',
  tiktok: '#25F4EE',
  vimeo: '#1AB7EA',
  link: '#A1A1AA',
};

function parse(url: string): URL | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null;
  } catch {
    return null;
  }
}

const matches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

export function providerOf(url: string | null | undefined): VideoProvider {
  const u = url ? parse(url) : null;
  if (!u) return 'link';
  const host = u.hostname.toLowerCase();
  return HOSTS.find(([, domains]) => domains.some((d) => matches(host, d)))?.[0] ?? 'link';
}

/** The first http(s) link in shared text ("Olha esse vídeo https://youtu.be/…"). */
export function extractUrl(text: string | null | undefined): string | null {
  const m = text?.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0].replace(/[).,!?]+$/, '') : null;
}

export function youtubeId(url: string): string | null {
  const u = parse(url);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  let id: string | null = null;
  if (matches(host, 'youtu.be')) id = u.pathname.split('/')[1] ?? null;
  else if (u.pathname === '/watch') id = u.searchParams.get('v');
  else id = u.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/)?.[1] ?? null;
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** "1m30s" / "90" → seconds, for YouTube's ?t= */
function startSeconds(u: URL): number | null {
  const t = u.searchParams.get('t') ?? u.searchParams.get('start');
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : null;
}

/**
 * The official embed player for a link, or null when the site has none we can use
 * (then the video opens in its own app).
 */
export function embedFor(url: string): { src: string; aspect: number } | null {
  const u = parse(url);
  if (!u) return null;
  switch (providerOf(url)) {
    case 'youtube': {
      const id = youtubeId(url);
      if (!id) return null;
      const start = startSeconds(u);
      const vertical = u.pathname.startsWith('/shorts/');
      return {
        src: `https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1${start ? `&start=${start}` : ''}`,
        aspect: vertical ? 9 / 16 : 16 / 9,
      };
    }
    case 'instagram': {
      const m = u.pathname.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([^/?#]+)/);
      if (!m) return null;
      const kind = m[1] === 'reels' ? 'reel' : m[1];
      return { src: `https://www.instagram.com/${kind}/${m[2]}/embed/`, aspect: 9 / 16 };
    }
    case 'facebook':
      return {
        src: `https://www.facebook.com/plugins/video.php?show_text=false&autoplay=true&href=${encodeURIComponent(url)}`,
        aspect: 9 / 16,
      };
    case 'tiktok': {
      const id = u.pathname.match(/\/video\/(\d+)/)?.[1];
      return id ? { src: `https://www.tiktok.com/embed/v2/${id}`, aspect: 9 / 16 } : null;
    }
    case 'vimeo': {
      const id = u.pathname.match(/\/(\d+)/)?.[1];
      return id ? { src: `https://player.vimeo.com/video/${id}?autoplay=1`, aspect: 16 / 9 } : null;
    }
    default:
      return null;
  }
}
