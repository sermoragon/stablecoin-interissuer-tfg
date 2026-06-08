const DEFAULT_BACKEND_API_BASE_URL = 'http://localhost:3000';

function getBackendApiBaseUrl() {
  return (
    process.env.API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    DEFAULT_BACKEND_API_BASE_URL
  );
}

function tryParseJson(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

interface RouteContext {
  params: Promise<{
    correlationId: string;
  }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { correlationId } = await context.params;

  const backendUrl = `${getBackendApiBaseUrl()}/ops/payments/by-correlation/${encodeURIComponent(
    correlationId
  )}`;

  try {
    const response = await fetch(backendUrl, {
      method: 'GET',
      cache: 'no-store'
    });

    const responseText = await response.text();
    const parsedBody = tryParseJson(responseText);

    if (!response.ok) {
      return Response.json(
        {
          message: 'Backend correlation search failed',
          statusCode: response.status,
          backendUrl,
          backendResponse: parsedBody ?? responseText
        },
        {
          status: response.status
        }
      );
    }

    return Response.json(parsedBody ?? { rawResponse: responseText });
  } catch (error) {
    return Response.json(
      {
        message: 'Could not reach backend correlation search endpoint',
        backendUrl,
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      {
        status: 502
      }
    );
  }
}