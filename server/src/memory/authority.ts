/** Rank of a fact's origin, lowest first. A lower rank never replaces a higher one. */
export const authorities = ['model_extraction', 'third_party_data', 'human_note', 'crm_human_field'] as const;
export type Authority = (typeof authorities)[number];

export const outranks = (a: Authority, b: Authority) => authorities.indexOf(a) > authorities.indexOf(b);
