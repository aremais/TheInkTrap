// Shop checkout collects a buyer, both addresses, and a card.
// The card number and the security code are checked here and then dropped.
// Callers may keep the last four digits from the sandbox charge. They do not
// get the number or the code back.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERSON = /^[\p{L}][\p{L} .'-]*$/u;

export const SHIPPING_METHODS = [
  { id: "media", label: "Media Mail", detail: "4–8 days", cents: 499 },
  { id: "ground", label: "Ground", detail: "2–5 days", cents: 850 },
];

export const COUNTRIES = ["United States", "Canada", "United Kingdom"];

export function parseCheckout(body) {
  const source = body ?? {};
  const values = {
    name: clip(source.name, 80),
    email: clip(source.email, 120),
    phone: clip(source.phone, 20),
    bill_line1: clip(source.bill_line1, 80),
    bill_line2: clip(source.bill_line2, 80),
    bill_city: clip(source.bill_city, 80),
    bill_region: clip(source.bill_region, 40),
    bill_postal: clip(source.bill_postal, 12),
    bill_country: clip(source.bill_country, 56),
    ship_same: source.ship_same === "1" || source.ship_same === "on",
    ship_line1: clip(source.ship_line1, 80),
    ship_line2: clip(source.ship_line2, 80),
    ship_city: clip(source.ship_city, 80),
    ship_region: clip(source.ship_region, 40),
    ship_postal: clip(source.ship_postal, 12),
    ship_country: clip(source.ship_country, 56),
    shipping_method: clip(source.shipping_method, 20),
    card_name: clip(source.card_name, 80),
    exp_month: digits(source.exp_month).slice(0, 2),
    exp_year: digits(source.exp_year).slice(0, 4),
  };

  const fail = (error) => ({ ok: false, values, error });
  if (collapse(source.name).length > 80) return fail("That name is too long.");
  const name = person(values.name);
  if (!name) return fail("Enter a name.");
  if (values.email.length > 120 || !EMAIL.test(values.email)) {
    return fail("Please enter a valid email.");
  }
  const phone = cleanPhone(source.phone);
  if (phone === null) return fail("Enter a phone number with the area code.");

  const billing = readAddress(source, "bill", fail);
  if (billing.error) return billing.error;

  let shippingAddress;
  if (values.ship_same) {
    shippingAddress = billing.address;
    values.ship_line1 = billing.address.line1;
    values.ship_line2 = billing.address.line2;
    values.ship_city = billing.address.city;
    values.ship_region = billing.address.region;
    values.ship_postal = billing.address.postal;
    values.ship_country = billing.address.country;
  } else {
    const shipping = readAddress(source, "ship", fail);
    if (shipping.error) return shipping.error;
    shippingAddress = shipping.address;
  }

  const method = SHIPPING_METHODS.find((item) => item.id === values.shipping_method);
  if (!method) return fail("Choose a shipping method.");

  const card = parseCardFields(source);
  if (!card.ok) return fail(card.error);

  values.name = name;
  values.phone = phone;
  values.card_name = card.card.name;
  values.exp_month = String(card.card.expMonth).padStart(2, "0");
  values.exp_year = String(card.card.expYear);

  return {
    ok: true,
    values,
    buyer: {
      name,
      email: values.email,
      phone,
      billing: billing.address,
      shippingAddress,
      method,
    },
    card: card.card,
  };
}

export function parseCardFields(source) {
  const body = source ?? {};
  const cardName = person(clip(body.card_name, 80));
  if (!cardName) return { ok: false, error: "Enter the name on the card." };
  const cardNumber = String(body.card_number ?? "").trim();
  if (!cardNumber) return { ok: false, error: "Enter the card number." };
  const expiry = readExpiry(digits(body.exp_month).slice(0, 2), digits(body.exp_year).slice(0, 4));
  if (!expiry) return { ok: false, error: "Enter an expiration date that has not passed." };
  const cvc = String(body.cvc ?? "").trim();
  if (!/^\d{3}$/.test(cvc)) return { ok: false, error: "Enter the 3-digit security code." };
  return {
    ok: true,
    card: {
      name: cardName,
      number: cardNumber,
      expMonth: expiry.month,
      expYear: expiry.year,
      cvc,
    },
  };
}

export function formatAddress(name, address) {
  const cityLine = [address.city, address.region].filter(Boolean).join(", ");
  const locality = [cityLine, address.postal].filter(Boolean).join(" ");
  return [name, address.line1, address.line2, locality, address.country].filter(Boolean);
}

function readAddress(source, prefix, fail) {
  const line1 = collapse(source[`${prefix}_line1`]);
  const line2 = collapse(source[`${prefix}_line2`]);
  const city = collapse(source[`${prefix}_city`]);
  const region = collapse(source[`${prefix}_region`]);
  const postalRaw = collapse(source[`${prefix}_postal`]);
  const country = collapse(source[`${prefix}_country`]);

  if (!line1 || line1.length < 3 || !/\d/.test(line1) || !/[\p{L}]/u.test(line1)) {
    return { error: fail(prefix === "ship" ? "Enter the shipping street address." : "Enter the street address.") };
  }
  if (line1.length > 80 || line2.length > 80) return { error: fail("That address line is too long.") };
  if (!city || city.length < 2 || city.length > 80 || !/[\p{L}]/u.test(city)) {
    return { error: fail(prefix === "ship" ? "Enter the shipping city." : "Enter the city.") };
  }
  if (!region || region.length < 2 || region.length > 40 || !/^[\p{L}][\p{L} .'-]*$/u.test(region)) {
    return { error: fail(prefix === "ship" ? "Enter the shipping state or region." : "Enter the state or region.") };
  }
  if (!COUNTRIES.includes(country)) return { error: fail("Choose a country.") };
  const postal = normalizePostal(postalRaw, country);
  if (!postal) return { error: fail(postalMessage(prefix, country)) };

  return {
    address: {
      line1,
      line2,
      city,
      region,
      postal,
      country,
    },
  };
}

function postalMessage(prefix, country) {
  if (prefix === "ship") {
    return country === "United States" ? "Enter a shipping ZIP code." : "Enter the shipping postal code.";
  }
  return country === "United States" ? "Enter a ZIP code." : "Enter the postal code.";
}

function normalizePostal(postal, country) {
  if (country === "United States") {
    return /^\d{5}(?:-\d{4})?$/.test(postal) ? postal : null;
  }
  if (country === "Canada") {
    const compact = postal.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(compact)) return null;
    return `${compact.slice(0, 3)} ${compact.slice(3)}`;
  }
  const code = postal.toUpperCase().replace(/\s+/g, " ");
  return /^[A-Z0-9][A-Z0-9 ]{2,7}$/.test(code) ? code : null;
}

function readExpiry(monthText, yearText) {
  const month = Number(monthText);
  let year = Number(yearText);
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(year)) return null;
  if (year < 100) year += 2000;
  const now = new Date();
  const limit = now.getFullYear() + 15;
  if (year < now.getFullYear() || year > limit) return null;
  const end = new Date(year, month, 1);
  if (end <= now) return null;
  return { month, year };
}

function person(value) {
  if (!value || value.length > 80 || !PERSON.test(value)) return null;
  return value;
}

function cleanPhone(value) {
  const phone = collapse(value);
  if (!phone) return "";
  if (phone.length > 20) return null;
  const count = phone.replace(/\D/g, "").length;
  if (count < 10 || count > 15) return null;
  return phone;
}

function collapse(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function clip(value, max) {
  return collapse(value).slice(0, max);
}

function digits(value) {
  return String(value ?? "").replace(/\D/g, "");
}
