export function founderId(user: { id: string; is_anonymous?: boolean } | null | undefined) {
  return user && !user.is_anonymous ? user.id : null;
}
