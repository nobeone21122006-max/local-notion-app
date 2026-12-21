// src/services/githubIssuesService.ts
export interface GitHubIssueItem {
  key: string; // owner/repo#number
  repo: string;
  number: number;
  title: string;
  htmlUrl: string;
  labels: string[];
  updatedAt: string;
  bodyPreview: string;
}

const REPOS_STORAGE_KEY = 'local_notion_github_repos_v1';

export function getSavedGitHubRepos(): string[] {
  try {
    const raw = localStorage.getItem(REPOS_STORAGE_KEY);
    if (!raw) return ['nobeone21122006-max/local-notion-app'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((s) => typeof s === 'string' && s.includes('/'))
      : [];
  } catch {
    return [];
  }
}

export function saveGitHubRepos(repos: string[]): void {
  localStorage.setItem(REPOS_STORAGE_KEY, JSON.stringify(repos));
}

export function normalizeRepoInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  // Hỗ trợ dán URL https://github.com/owner/repo hoặc dạng owner/repo
  const urlMatch = trimmed.match(
    /github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)/i
  );
  if (urlMatch) {
    return `${urlMatch[1]}/${urlMatch[2].replace(/\.git$/i, '')}`;
  }
  const slugMatch = trimmed.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2].replace(/\.git$/i, '')}`;
  }
  return null;
}

export async function fetchRepoOpenIssues(
  repoSlug: string,
  token?: string | null
): Promise<GitHubIssueItem[]> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  const res = await fetch(
    `https://api.github.com/repos/${repoSlug}/issues?state=open&per_page=30&sort=updated`,
    { headers }
  );

  if (res.status === 404) {
    throw new Error(
      `Không tìm thấy repo "${repoSlug}" (nếu là repo riêng tư, hãy nhập GitHub Token có quyền đọc Issues).`
    );
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `Không có quyền truy cập "${repoSlug}" hoặc đã chạm giới hạn 60 lượt/giờ của GitHub API (hãy nhập Token).`
    );
  }
  if (!res.ok) {
    throw new Error(`Lỗi GitHub API (${res.status}) khi tải ${repoSlug}`);
  }

  const rawList = (await res.json()) as any[];
  if (!Array.isArray(rawList)) return [];

  // Loại bỏ Pull Requests (GitHub API trả cả PR trong endpoint /issues)
  return rawList
    .filter((item) => item && !item.pull_request)
    .map((item) => ({
      key: `${repoSlug}#${item.number}`,
      repo: repoSlug,
      number: Number(item.number),
      title: String(item.title || 'Untitled issue'),
      htmlUrl: String(item.html_url || ''),
      labels: Array.isArray(item.labels)
        ? item.labels.map((l: any) => String(l?.name || '')).filter(Boolean)
        : [],
      updatedAt: String(item.updated_at || ''),
      bodyPreview: String(item.body || '').slice(0, 160),
    }));
}
