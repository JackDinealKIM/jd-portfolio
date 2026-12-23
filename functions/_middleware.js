export async function onRequest(context) {
  const url = new URL(context.request.url);

  if (url.hostname !== "localup.kr") {
    url.hostname = "localup.kr";
    url.protocol = "https:";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }

  return context.next();
}
