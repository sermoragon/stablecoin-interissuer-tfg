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
    paymentId: string;
  }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { paymentId } = await context.params;
  const body = await request.json().catch(() => ({}));

  const backendUrl = `${getBackendApiBaseUrl()}/orchestration/payments/${encodeURIComponent(
    paymentId
  )}/settle-xrpl`;

  try {
    const response = await fetch(backendUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body),
      cache: 'no-store'
    });

    const responseText = await response.text();
    const parsedBody = tryParseJson(responseText);

    if (!response.ok) {
      return Response.json(
        {
          message: 'Backend settlement request failed',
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
        message: 'Could not reach backend settlement endpoint',
        backendUrl,
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      {
        status: 502
      }
    );
  }
}