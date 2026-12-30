export function paymentPhone(value) {
  let number = String(value).replace(/[\s()-]/g, '').replace(/^00/, '+');
  if (/^\+?94/.test(number)) {
    number = number.replace(/^\+?940?/, '');
    return /^[1-9]\d{8}$/.test(number) ? '+94' + number : null;
  }
  if (/^0[1-9]\d{8}$/.test(number)) return '+94' + number.slice(1);
  if (/^7\d{8}$/.test(number)) return '+94' + number;
  if (/^\+[1-9]\d{6,14}$/.test(number)) return number;
  if (/^[1-9]\d{9,14}$/.test(number)) return '+' + number;
  return null;
}

export const phoneHint = 'Enter a Sri Lankan number like 077 123 4567 or include the international country code, e.g. +44 7700 900123.';
