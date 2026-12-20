// src/services/googleDocsService.ts
export interface GoogleDocItem {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink: string;
}

export async function listGoogleDocs(
  accessToken: string,
  searchQuery = ''
): Promise<GoogleDocItem[]> {
  const conditions = [
    "mimeType='application/vnd.google-apps.document'",
    'trashed=false',
  ];

  if (searchQuery.trim()) {
    const escaped = searchQuery.trim().replace(/'/g, "\\'");
    conditions.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: conditions.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '25',
  });

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok) {
    throw new Error(`Lỗi tải danh sách Docs (${res.status})`);
  }

  const data = await res.json();
  return (data.files ?? []) as GoogleDocItem[];
}

export async function createGoogleDoc(
  accessToken: string,
  title: string
): Promise<GoogleDocItem> {
  const cleanTitle = title.trim() || 'Tài liệu mới';

  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: cleanTitle,
        mimeType: 'application/vnd.google-apps.document',
      }),
    }
  );

  if (res.status === 401 || res.status === 403) {
    throw new Error('PERMISSION_REQUIRED');
  }

  if (!res.ok) {
    throw new Error(`Không thể tạo Google Docs mới (${res.status})`);
  }

  const data = await res.json();
  return {
    id: data.id,
    name: data.name || cleanTitle,
    modifiedTime: data.modifiedTime || new Date().toISOString(),
    webViewLink:
      data.webViewLink || `https://docs.google.com/document/d/${data.id}/edit`,
  };
}

export async function getGoogleDocName(
  accessToken: string,
  docId: string
): Promise<string | null> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(docId)}?fields=name`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data?.name === 'string' && data.name.trim()
      ? data.name.trim()
      : null;
  } catch {
    return null;
  }
}
