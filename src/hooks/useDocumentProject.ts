// setDocumentProject (J1c-2, D-J1C-4, R-J1C-1) — the project a document
// belongs to: PATCH documents/<id>/project/ {project_id: <uuid or null>}.
// Owner only; the server decides. It changes the document and nothing else:
// lines already posted keep their own project. Client lane only. Answer
// (document_views.py:237-242): {document_id, project_id, project_name}.
import api from '@/utils/api';

export interface DocumentProjectAnswer {
  document_id: number;
  project_id: string | null;
  project_name: string | null;
}

export const documentProjectUrl = (documentId: number) =>
  `/api/accounting/documents/${documentId}/project/`;

export const setDocumentProject = (documentId: number, projectId: string | null) =>
  api.patch(documentProjectUrl(documentId), { project_id: projectId });
