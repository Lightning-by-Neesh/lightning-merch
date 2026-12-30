export function validEmail(email) {
  if (typeof email !== 'string' || email.length > 254) return false;
  const [local, domain, extra] = email.split('@');
  if (!local || !domain || extra !== undefined || local.length > 64) return false;
  if (!local.split('.').every(part => /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i.test(part))) return false;
  const labels = domain.split('.');
  return labels.length > 1 && /^[a-z]{2,63}$/i.test(labels.at(-1)) &&
    labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export const emailHint = 'Check the email address, including the part after @, e.g. name@example.com.';
export const validName = value => value.trim().length >= 2 && /\p{L}/u.test(value);
