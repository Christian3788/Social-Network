export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  avatar: string;
  nickname: string;
  about_me: string;
  is_public: number;
  created_at: string;
}

export interface DirectoryUser {
  id: string;
  first_name: string;
  last_name: string;
  avatar: string;
  nickname: string;
  about_me: string;
  is_public: number;
  follow_status: 'pending' | 'accepted' | null;
  followed_by_status: 'pending' | 'accepted' | null;
  followers_count: number;
  following_count: number;
}

export interface CommentItem {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  image: string;
  created_at: string;
  first_name: string;
  last_name: string;
  avatar: string;
  nickname: string;
}

export type PostPrivacy = 'public' | 'almost_private' | 'private';

export interface PostItem {
  id: string;
  user_id: string;
  group_id: string | null;
  content: string;
  image: string;
  privacy: PostPrivacy;
  created_at: string;
  first_name: string;
  last_name: string;
  avatar: string;
  nickname: string;
  likes_count: number;
  liked_by_me: boolean;
  comments: CommentItem[];
  comments_count: number;
}

export interface ActivityItem {
  id: string;
  created_at: string;
  activity_type: 'post' | 'comment' | 'group';
  summary: string;
  group_id?: string;
}

export interface ProfilePayload {
  profile: Partial<User> & {
    id: string;
    first_name: string;
    last_name: string;
    avatar: string;
    nickname: string;
    is_public: number;
  };
  can_view_details: boolean;
  is_owner: boolean;
  follow_status: 'pending' | 'accepted' | null;
  followed_by_status: 'pending' | 'accepted' | null;
  followers_count: number;
  following_count: number;
  followers: Array<{
    id: string;
    first_name: string;
    last_name: string;
    avatar: string;
    nickname: string;
    is_public: number;
  }>;
  following: Array<{
    id: string;
    first_name: string;
    last_name: string;
    avatar: string;
    nickname: string;
    is_public: number;
  }>;
  posts: PostItem[];
  activity: ActivityItem[];
}

export interface GroupSummary {
  id: string;
  creator_id: string;
  title: string;
  description: string;
  created_at: string;
  creator_first_name: string;
  creator_last_name: string;
  members_count: number;
  events_count?: number;
  membership_status: 'invited' | 'requested' | 'accepted' | null;
  membership_role: 'creator' | 'member' | null;
}

export interface GroupEvent {
  id: string;
  group_id: string;
  creator_id: string;
  title: string;
  description: string;
  event_time: string;
  created_at: string;
  creator_first_name: string;
  creator_last_name: string;
  going: Array<{ id: string; first_name: string; last_name: string; avatar: string }>;
  not_going: Array<{ id: string; first_name: string; last_name: string; avatar: string }>;
  my_response: 'going' | 'not_going' | null;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  recipient_id?: string;
  group_id?: string;
  content: string;
  is_read?: number;
  created_at: string;
  first_name: string;
  last_name: string;
  avatar: string;
  nickname: string;
}

export interface ChatContact {
  id: string;
  first_name: string;
  last_name: string;
  avatar: string;
  nickname: string;
  is_public: number;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface GroupChatItem {
  id: string;
  title: string;
  last_message: string | null;
  last_message_at: string | null;
  members_count: number;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  actor_id: string;
  type:
    | 'follow_request'
    | 'follow_accepted'
    | 'new_follower'
    | 'group_invite'
    | 'group_join_request'
    | 'group_event'
    | 'post_comment';
  entity_id: string | null;
  message: string;
  is_read: number;
  status: 'pending' | 'accepted' | 'declined' | 'info';
  created_at: string;
  actor_first_name: string;
  actor_last_name: string;
  actor_avatar: string;
  actor_nickname: string;
}

export type ActiveTab = 'feed' | 'people' | 'groups' | 'messages' | 'profile';
