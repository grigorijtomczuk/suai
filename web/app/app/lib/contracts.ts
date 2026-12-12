export type UserDTO = { id: string; name: string; email: string };

export type QuestDTO = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  address: string;
  image: string;
  imageAlt: string;
  latitude: number;
  longitude: number;
  isFavorite: boolean;
};
