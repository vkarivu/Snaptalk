export interface User { id: string; name: string; avatar: string | null }
export interface Me extends User { email: string | null; registered: boolean; owner?: boolean; lat: number | null; lng: number | null }
export interface ServerConfig { google: boolean; apple: boolean; devLogin: boolean; review: boolean; contactEmail: string | null; groupRadiusMeters: number; lifetimeHours: number }
export interface Message {
  id: string; threadId: string | null; conversationId: string | null; isPost: boolean;
  body: string; user: User; createdAt: string; expiresAt: string;
}
export interface PersonHit {
  postId: string; user: User; body: string; reason: string; threadId: string;
  lat: number; lng: number; distance: number; createdAt: string; expiresAt: string;
}
export interface ThreadHit {
  id: string; reason: string; lat: number; lng: number; people: number; distance: number;
  last: { name: string; body: string; at: string };
}
export interface Conversation {
  id: string; user: User; unread: number;
  last: { body: string; mine: boolean; at: string; expiresAt: string };
}
export interface Report { id: string; reason: string; name: string; text: string | null; createdAt: string; user: User | null }
export interface Bounds { west: number; south: number; east: number; north: number }
export type LiveEvent =
  | { type: 'ready' }
  | { type: 'report' }
  | { type: 'message'; message: Message }
  | { type: 'deleted'; messageId: string };
