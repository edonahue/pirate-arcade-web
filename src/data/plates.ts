export interface Plate {
  id: string;
  file: string;
  width: number;
  height: number;
  alt: string;
  title: string;
  by: string;
  holder: string;
  record: string;
  rights: string;
  note?: string;
}

export const plates: Plate[] = [
  {
    id: "pirates-before-panama",
    file: "pirates-before-panama.webp",
    width: 640,
    height: 391,
    title: "The battle between the Spaniards and the buccaneers before Panama",
    by: "Engraving from Exquemelin, Bucaniers of America, London, 1684",
    holder: "Library of Congress",
    record: "https://www.loc.gov/item/2004672308/",
    rights: "No known restrictions on publication",
    alt: "Engraving: rows of soldiers and riders fight on a plain before a walled city, with ships in the bay behind",
  },
  {
    id: "cannon-shot",
    file: "cannon-shot-van-de-velde.webp",
    width: 900,
    height: 1058,
    title: "The Cannon Shot",
    by: "Willem van de Velde the Younger, about 1680",
    holder: "Rijksmuseum, Amsterdam",
    record: "https://www.rijksmuseum.nl/en/collection/SK-C-244",
    rights: "Public domain (CC0)",
    alt: "Painting: a Dutch warship on calm water fires a gun, white smoke beside its hull, two small boats nearby",
  },
  {
    id: "william-rex",
    file: "william-rex-model.webp",
    width: 900,
    height: 818,
    title: "Model of the William Rex",
    by: "Made at the dockyards in Vlissingen, 1698",
    holder: "Rijksmuseum, Amsterdam",
    record: "https://www.rijksmuseum.nl/en/collection/NG-MC-651",
    rights: "Public domain (CC0)",
    alt: "Model of a three-masted Dutch warship with two rows of guns and full rigging",
    note: "A Dutch warship of the time, with 74 guns. The real ones were more than twelve times as long.",
  },
  {
    id: "el-morro-san-juan",
    file: "el-morro-san-juan.webp",
    width: 866,
    height: 618,
    title: "El Morro, San Juan, Puerto Rico",
    by: "Detroit Publishing Co., between 1890 and 1910",
    holder: "Library of Congress",
    record: "https://www.loc.gov/item/2016806692/",
    rights: "No known restrictions on publication",
    alt: "Old photograph: the fort El Morro on its dark headland above a calm sea, clouds behind it",
    note: "The fort in the game is named after this one.",
  },
  {
    id: "moll-west-indies",
    file: "moll-west-indies.webp",
    width: 1000,
    height: 603,
    title: "A map of the West-Indies",
    by: "Herman Moll, London, 1715",
    holder: "Library of Congress",
    record: "https://www.loc.gov/item/gm71005442/",
    rights: "Public domain (published 1715)",
    alt: "Old hand-colored map of the Caribbean with the routes of the Spanish fleets and five small harbor plans",
    note: "It shows the trade winds and the routes of the Spanish treasure fleets.",
  },
];

export function plate(id: string): Plate {
  const found = plates.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Unknown plate: ${id}`);
  }
  return found;
}
