export function pagination(query = {}) {
  const parsedPage = Number.parseInt(query.page, 10);
  const parsedLimit = Number.parseInt(query.limit, 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const limit = Math.min(
    100,
    Math.max(1, Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 20)
  );
  return { page, limit, skip: (page - 1) * limit };
}
