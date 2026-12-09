export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawCode = Number(searchParams.get("code") || "200");
  const code =
    rawCode >= 200 && rawCode <= 599 ? Math.floor(rawCode) : 200;

  return new Response(
    JSON.stringify({
      status: code,
      message: `Simulated HTTP ${code} response from QA Test Lab`,
      timestamp: new Date().toISOString(),
    }),
    {
      status: code,
      headers: {
        "Content-Type": "application/json",
      },
    }
  );
}
