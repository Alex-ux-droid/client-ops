// Категорії роботи: клієнти, партнери, свої проєкти (Капусточка тощо) і особисте (задача без проєкту).
// На сервері це clients.kind (client / partner / own_product); personal — задача без клієнта.
export type Kind = 'client' | 'partner' | 'own_product' | 'personal';
export const KINDS: { k: Kind; many: string; one: string; color: string }[] = [
  { k: 'client', many: 'Клієнти', one: 'Клієнт', color: '#FF5A1F' },
  { k: 'partner', many: 'Партнери', one: 'Партнер', color: '#0A84FF' },
  { k: 'own_product', many: 'Свої', one: 'Свій проєкт', color: '#BF5AF2' },
  { k: 'personal', many: 'Особисте', one: 'Особисте', color: '#30B0C7' },
];
export const kindOf = (k?: string | null) => KINDS.find((x) => x.k === k) ?? KINDS[0];
