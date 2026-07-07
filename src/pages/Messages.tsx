import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { 
  collection, query, where, orderBy, onSnapshot, 
  addDoc, serverTimestamp, doc, getDoc, setDoc, 
  updateDoc, limit, getDocs, arrayUnion, increment
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../AuthContext';
import { Conversation, DirectMessage, UserProfile } from '../types';
import { 
  Send, Search, User, MessageSquare, 
  ChevronLeft, MoreVertical, Phone, Video,
  Image as ImageIcon, Smile, Paperclip,
  Trophy, Building2, UserPlus, X,
  Trash2, Eraser, Ban
} from 'lucide-react';
import EmojiPicker, { EmojiClickData, Theme } from 'emoji-picker-react';
import { Link } from 'react-router-dom';
import { Tournament, Organization } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { safeFormat } from '../utils/date';
import toast from 'react-hot-toast';

const Messages: React.FC = () => {
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const targetUid = searchParams.get('uid');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [participants, setParticipants] = useState<{ [key: string]: UserProfile }>({});
  const [searchQuery, setSearchQuery] = useState('');
  
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState<'tournaments' | 'organizations' | 'users' | null>(null);
  const [searchModalQuery, setSearchModalQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [attachmentData, setAttachmentData] = useState<{ [key: string]: any }>({});
  
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Fetch all conversations for the current user
  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'conversations'),
      where('participants', 'array-contains', user.uid),
      orderBy('updatedAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const convs = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as Conversation))
        .filter(c => !c.deletedBy?.includes(user.uid));
      
      setConversations(convs);
      
      // Fetch participant profiles
      const uids = new Set<string>();
      convs.forEach(c => c.participants.forEach(uid => uids.add(uid)));
      
      const newParticipants = { ...participants };
      for (const uid of uids) {
        if (!newParticipants[uid]) {
          const userDoc = await getDoc(doc(db, 'users', uid));
          if (userDoc.exists()) {
            newParticipants[uid] = userDoc.data() as UserProfile;
          }
        }
      }
      setParticipants(newParticipants);
      setLoading(false);
    }, (error) => {
      console.error("Conversations snapshot error:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  // Handle targetUid from URL (start new conversation)
  useEffect(() => {
    if (!user || !targetUid || loading) return;

    const checkConversation = async () => {
      // Check if conversation already exists
      const existing = conversations.find(c => 
        c.participants.length === 2 && 
        c.participants.includes(targetUid) && 
        c.participants.includes(user.uid)
      );

      if (existing) {
        setActiveConversation(existing);
      } else {
        // Create new conversation
        try {
          const newConvData = {
            participants: [user.uid, targetUid],
            updatedAt: serverTimestamp(),
            lastMessage: 'Started a new conversation',
            lastTimestamp: serverTimestamp()
          };
          const docRef = await addDoc(collection(db, 'conversations'), newConvData);
          setActiveConversation({ id: docRef.id, ...newConvData } as any);
          
          // Fetch target user profile if not already fetched
          if (!participants[targetUid]) {
            const userDoc = await getDoc(doc(db, 'users', targetUid));
            if (userDoc.exists()) {
              setParticipants(prev => ({ ...prev, [targetUid]: userDoc.data() as UserProfile }));
            }
          }
        } catch (error) {
          console.error("Error creating conversation:", error);
          toast.error("Failed to start conversation");
        }
      }
    };

    checkConversation();
  }, [targetUid, user, loading, conversations]);

  // Reset unread count when conversation is opened
  useEffect(() => {
    if (activeConversation && user && activeConversation.unreadCount?.[user.uid] > 0) {
      updateDoc(doc(db, 'conversations', activeConversation.id), {
        [`unreadCount.${user.uid}`]: 0
      }).catch(err => console.error("Error resetting unread count:", err));
    }
  }, [activeConversation, user]);

  // Fetch messages for active conversation
  useEffect(() => {
    if (!activeConversation) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, 'direct_messages'),
      where('conversationId', '==', activeConversation.id),
      where('participants', 'array-contains', user.uid),
      orderBy('timestamp', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const clearedAt = activeConversation.clearedAt?.[user.uid];
      const msgs = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as DirectMessage))
        .filter(m => {
          if (m.deletedBy?.includes(user.uid)) return false;
          if (clearedAt) {
            const msgTime = m.timestamp?.toDate ? m.timestamp.toDate() : m.timestamp;
            const clearTime = clearedAt.toDate ? clearedAt.toDate() : clearedAt;
            if (msgTime && clearTime && msgTime < clearTime) return false;
          }
          return true;
        });
      setMessages(msgs);
    }, (error) => {
      console.error("Messages snapshot error:", error);
    });

    return () => unsubscribe();
  }, [activeConversation]);

  // Fetch attachment data
  useEffect(() => {
    const fetchAttachments = async () => {
      const uids = new Set<string>();
      const tids = new Set<string>();
      const oids = new Set<string>();

      messages.forEach(msg => {
        if (msg.type === 'user' && msg.attachmentId) uids.add(msg.attachmentId);
        if (msg.type === 'tournament' && msg.attachmentId) tids.add(msg.attachmentId);
        if (msg.type === 'organization' && msg.attachmentId) oids.add(msg.attachmentId);
      });

      const newlyFetched: any = {};
      let changed = false;

      for (const uid of uids) {
        if (!attachmentData[uid] && !newlyFetched[uid]) {
          try {
            const d = await getDoc(doc(db, 'users', uid));
            if (d.exists()) {
              newlyFetched[uid] = d.data();
              changed = true;
            }
          } catch (err) {
            console.error(`Error fetching user attachment ${uid}:`, err);
          }
        }
      }
      for (const tid of tids) {
        if (!attachmentData[tid] && !newlyFetched[tid]) {
          try {
            const d = await getDoc(doc(db, 'tournaments', tid));
            if (d.exists()) {
              newlyFetched[tid] = d.data();
              changed = true;
            }
          } catch (err) {
            console.error(`Error fetching tournament attachment ${tid}:`, err);
          }
        }
      }
      for (const oid of oids) {
        if (!attachmentData[oid] && !newlyFetched[oid]) {
          try {
            const d = await getDoc(doc(db, 'organizations', oid));
            if (d.exists()) {
              newlyFetched[oid] = d.data();
              changed = true;
            }
          } catch (err) {
            console.error(`Error fetching organization attachment ${oid}:`, err);
          }
        }
      }

      if (changed) {
        setAttachmentData((prev: any) => ({ ...prev, ...newlyFetched }));
      }
    };

    if (messages.length > 0) fetchAttachments();
  }, [messages]);

  const handleSendMessage = async (e: React.FormEvent, type: 'text' | 'tournament' | 'organization' | 'user' = 'text', attachmentId?: string) => {
    if (e) e.preventDefault();
    if (!user || !activeConversation) return;
    
    // Check if blocked
    if (activeConversation.blockedBy?.length) {
      toast.error("Cannot send message. This conversation is blocked.");
      return;
    }

    if (type === 'text' && !newMessage.trim()) return;

    const text = type === 'text' ? newMessage.trim() : `Shared a ${type}`;
    if (type === 'text') setNewMessage('');

    try {
      const otherUid = activeConversation.participants.find(uid => uid !== user.uid);
      const messageData: any = {
        conversationId: activeConversation.id,
        senderUid: user.uid,
        participants: activeConversation.participants,
        text,
        type,
        timestamp: serverTimestamp()
      };

      if (attachmentId) {
        messageData.attachmentId = attachmentId;
      }

      await addDoc(collection(db, 'direct_messages'), messageData);

      const updateData: any = {
        lastMessage: text,
        lastTimestamp: serverTimestamp(),
        updatedAt: serverTimestamp(),
        deletedBy: [] // Reset deletedBy when a new message is sent
      };

      if (otherUid) {
        updateData[`unreadCount.${otherUid}`] = increment(1);
      }

      await updateDoc(doc(db, 'conversations', activeConversation.id), updateData);
    } catch (error) {
      console.error("Error sending message:", error);
      toast.error("Failed to send message");
    }
  };

  const handleBlock = async (convId: string) => {
    if (!user) return;
    const conv = conversations.find(c => c.id === convId) || (activeConversation?.id === convId ? activeConversation : null);
    if (!conv) return;

    const isBlocked = conv.blockedBy?.includes(user.uid);
    const newBlockedBy = isBlocked 
      ? conv.blockedBy?.filter(id => id !== user.uid) || []
      : [...(conv.blockedBy || []), user.uid];

    try {
      await updateDoc(doc(db, 'conversations', convId), {
        blockedBy: newBlockedBy
      });
      toast.success(isBlocked ? "Unblocked user" : "Blocked user");
    } catch (error) {
      console.error("Error blocking user:", error);
      toast.error("Failed to update block status");
    }
  };

  const handleClearChat = async (convId: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'conversations', convId), {
        [`clearedAt.${user.uid}`]: serverTimestamp()
      });
      toast.success("Chat cleared");
    } catch (error) {
      console.error("Error clearing chat:", error);
      toast.error("Failed to clear chat");
    }
  };

  const handleDeleteChat = async (convId: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'conversations', convId), {
        deletedBy: arrayUnion(user.uid)
      });
      if (activeConversation?.id === convId) setActiveConversation(null);
      toast.success("Chat deleted");
    } catch (error) {
      console.error("Error deleting chat:", error);
      toast.error("Failed to delete chat");
    }
  };

  const handleSearchModal = async (query: string) => {
    setSearchModalQuery(query);
    if (!query.trim() || !showSearchModal) {
      setSearchResults([]);
      return;
    }

    setSearching(true);
    try {
      let q;
      if (showSearchModal === 'tournaments') {
        q = collection(db, 'tournaments');
      } else if (showSearchModal === 'organizations') {
        q = collection(db, 'organizations');
      } else {
        q = collection(db, 'users');
      }

      const snapshot = await getDocs(q);
      const seenIds = new Set<string>();
      const results = snapshot.docs
        .map(doc => ({ id: doc.id, ...(doc.data() as object) }))
        .filter((item: any) => {
          if (seenIds.has(item.id)) return false;
          seenIds.add(item.id);
          const name = item.name || item.username || item.fullName || '';
          return name.toLowerCase().includes(query.toLowerCase());
        })
        .slice(0, 10);
      
      setSearchResults(results);
    } catch (error) {
      console.error("Search error:", error);
    } finally {
      setSearching(false);
    }
  };

  const onEmojiClick = (emojiData: EmojiClickData) => {
    setNewMessage(prev => prev + emojiData.emoji);
    setShowEmojiPicker(false);
  };

  const getOtherParticipant = (conv: Conversation) => {
    const otherUid = conv.participants.find(uid => uid !== user?.uid);
    return otherUid ? participants[otherUid] : null;
  };

  const filteredConversations = conversations.filter(conv => {
    const other = getOtherParticipant(conv);
    return other?.username.toLowerCase().includes(searchQuery.toLowerCase());
  });

  if (!user) return null;

  return (
    <div className="h-[calc(100vh-12rem)] flex bg-white/5 rounded-[40px] border border-white/5 overflow-hidden">
      {/* Sidebar */}
      <div className={`w-full md:w-80 lg:w-96 border-r border-white/5 flex flex-col ${activeConversation ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-6 space-y-6">
          <h1 className="text-3xl font-black tracking-tighter">Messages</h1>
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
            <input 
              type="text"
              placeholder="Search conversations..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl pl-12 pr-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-6 space-y-1">
          {loading ? (
            <div className="py-10 text-center text-white/20 text-xs font-bold uppercase tracking-widest">Loading...</div>
          ) : filteredConversations.length > 0 ? (
            filteredConversations.map(conv => {
              const other = getOtherParticipant(conv);
              const isActive = activeConversation?.id === conv.id;
              
              return (
                <div
                  key={conv.id}
                  onClick={() => setActiveConversation(conv)}
                  className={`w-full flex items-center gap-4 p-4 rounded-2xl transition-all group cursor-pointer ${
                    isActive ? 'bg-emerald-500 text-black' : 'hover:bg-white/5'
                  }`}
                >
                  <div className="relative flex-shrink-0">
                    <img 
                      src={other?.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${other?.uid}`}
                      alt=""
                      className={`w-12 h-12 rounded-xl object-cover border-2 ${isActive ? 'border-black/20' : 'border-white/10'}`}
                      referrerPolicy="no-referrer"
                    />
                    <div className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 ${isActive ? 'bg-black border-emerald-500' : 'bg-emerald-500 border-[#0a0a0a]'}`} />
                  </div>
                  <div className="flex-1 text-left min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`font-bold truncate ${isActive ? 'text-black' : 'text-white'}`}>
                        {other?.username || 'Loading...'}
                      </p>
                      <div className="flex items-center gap-2">
                        {conv.unreadCount?.[user.uid] > 0 && (
                          <span className={`min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full text-[10px] font-bold ${isActive ? 'bg-black text-emerald-500' : 'bg-red-500 text-white'}`}>
                            {conv.unreadCount[user.uid]}
                          </span>
                        )}
                        {conv.lastTimestamp && (
                          <span className={`text-[10px] font-bold uppercase tracking-widest flex-shrink-0 ${isActive ? 'text-black/40' : 'text-white/20'}`}>
                            {safeFormat(conv.lastTimestamp.toDate ? conv.lastTimestamp.toDate() : conv.lastTimestamp, 'HH:mm')}
                          </span>
                        )}
                        <div className="relative">
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuId(activeMenuId === conv.id ? null : conv.id);
                            }}
                            className={`p-1 rounded-lg transition-colors ${isActive ? 'hover:bg-black/10 text-black/40' : 'hover:bg-white/10 text-white/20'}`}
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                          <AnimatePresence>
                            {activeMenuId === conv.id && (
                              <motion.div
                                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                                className="absolute right-0 top-full mt-2 w-48 bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl z-50 overflow-hidden"
                              >
                                <button 
                                  onClick={(e) => { e.stopPropagation(); handleBlock(conv.id); setActiveMenuId(null); }}
                                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                                >
                                  <Ban className="w-4 h-4 text-red-500" />
                                  {conv.blockedBy?.includes(user.uid) ? 'Unblock' : 'Block'}
                                </button>
                                <button 
                                  onClick={(e) => { e.stopPropagation(); handleClearChat(conv.id); setActiveMenuId(null); }}
                                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                                >
                                  <Eraser className="w-4 h-4 text-emerald-500" />
                                  Clear Chat
                                </button>
                                <button 
                                  onClick={(e) => { e.stopPropagation(); handleDeleteChat(conv.id); setActiveMenuId(null); }}
                                  className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                                >
                                  <Trash2 className="w-4 h-4 text-red-500" />
                                  Delete
                                </button>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                    </div>
                    <p className={`text-xs truncate ${isActive ? 'text-black/60' : 'text-white/40'}`}>
                      {conv.lastMessage}
                    </p>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-20 text-center space-y-4">
              <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center mx-auto text-white/10">
                <MessageSquare className="w-6 h-6" />
              </div>
              <p className="text-xs font-bold text-white/20 uppercase tracking-widest">No conversations found</p>
            </div>
          )}
        </div>
      </div>

      {/* Chat Area */}
      <div className={`flex-1 flex flex-col bg-black/20 ${!activeConversation ? 'hidden md:flex' : 'flex'}`}>
        {activeConversation ? (
          <>
            {/* Chat Header */}
            <div className="p-6 border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <button 
                  onClick={() => setActiveConversation(null)}
                  className="md:hidden p-2 hover:bg-white/5 rounded-lg text-white/40"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <img 
                      src={getOtherParticipant(activeConversation)?.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${getOtherParticipant(activeConversation)?.uid}`}
                      alt=""
                      className="w-10 h-10 rounded-xl object-cover border border-white/10"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-emerald-500 rounded-full border-2 border-[#0a0a0a]" />
                  </div>
                  <div>
                    <Link 
                      to={`/profile/${getOtherParticipant(activeConversation)?.uid}`}
                      className="font-bold tracking-tight hover:text-emerald-500 transition-colors"
                    >
                      {getOtherParticipant(activeConversation)?.username}
                    </Link>
                    <p className="text-[10px] text-emerald-500 font-black uppercase tracking-widest">Online</p>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <button 
                    onClick={() => setShowHeaderMenu(!showHeaderMenu)}
                    className="p-3 hover:bg-white/5 rounded-xl text-white/40 transition-colors"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>
                  <AnimatePresence>
                    {showHeaderMenu && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        className="absolute right-0 top-full mt-2 w-48 bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl z-50 overflow-hidden"
                      >
                        <button 
                          onClick={() => { handleBlock(activeConversation.id); setShowHeaderMenu(false); }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                        >
                          <Ban className="w-4 h-4 text-red-500" />
                          {activeConversation.blockedBy?.includes(user.uid) ? 'Unblock' : 'Block'}
                        </button>
                        <button 
                          onClick={() => { handleClearChat(activeConversation.id); setShowHeaderMenu(false); }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                        >
                          <Eraser className="w-4 h-4 text-emerald-500" />
                          Clear Chat
                        </button>
                        <button 
                          onClick={() => { handleDeleteChat(activeConversation.id); setShowHeaderMenu(false); }}
                          className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                        >
                          <Trash2 className="w-4 h-4 text-red-500" />
                          Delete
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {messages.map((msg, idx) => {
                const isMe = msg.senderUid === user.uid;
                const showAvatar = idx === 0 || messages[idx - 1].senderUid !== msg.senderUid;
                
                return (
                  <div 
                    key={msg.id}
                    className={`flex items-end gap-3 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    {!isMe && (
                      <div className="w-8 h-8 flex-shrink-0">
                        {showAvatar && (
                          <img 
                            src={getOtherParticipant(activeConversation)?.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${getOtherParticipant(activeConversation)?.uid}`}
                            alt=""
                            className="w-full h-full rounded-lg object-cover border border-white/10"
                            referrerPolicy="no-referrer"
                          />
                        )}
                      </div>
                    )}
                    <div className={`max-w-[70%] space-y-1 ${isMe ? 'items-end' : 'items-start'}`}>
                      <div className={`px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                        isMe 
                          ? 'bg-emerald-500 text-black rounded-br-none font-medium' 
                          : 'bg-white/5 text-white rounded-bl-none border border-white/10'
                      }`}>
                        {msg.type && msg.type !== 'text' && msg.attachmentId ? (
                          <div className="space-y-3 min-w-[200px]">
                            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest opacity-60">
                              {msg.type === 'tournament' && <Trophy className="w-3 h-3" />}
                              {msg.type === 'organization' && <Building2 className="w-3 h-3" />}
                              {msg.type === 'user' && <User className="w-3 h-3" />}
                              Shared {msg.type}
                            </div>
                            {attachmentData[msg.attachmentId] ? (
                              <Link 
                                to={
                                  msg.type === 'tournament' ? `/tournament/${msg.attachmentId}` :
                                  msg.type === 'organization' ? `/organization/${msg.attachmentId}` :
                                  `/profile/${msg.attachmentId}`
                                }
                                className={`block p-3 rounded-xl border transition-all ${
                                  isMe ? 'bg-black/10 border-black/10 hover:bg-black/20' : 'bg-white/5 border-white/10 hover:bg-white/10'
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <img 
                                    src={
                                      msg.type === 'tournament' && attachmentData[msg.attachmentId].gameTitle?.toLowerCase().includes('free fire')
                                        ? 'https://i.postimg.cc/4xWm8GH3/ff-icon.webp'
                                        : (attachmentData[msg.attachmentId].logo || 
                                           attachmentData[msg.attachmentId].avatar || 
                                           attachmentData[msg.attachmentId].image || 
                                           `https://api.dicebear.com/7.x/avataaars/svg?seed=${msg.attachmentId}`)
                                    }
                                    alt=""
                                    className="w-10 h-10 rounded-lg object-cover border border-white/10"
                                    referrerPolicy="no-referrer"
                                  />
                                  <div className="flex-1 min-w-0">
                                    <p className="font-bold truncate">
                                      {attachmentData[msg.attachmentId].name || attachmentData[msg.attachmentId].username || attachmentData[msg.attachmentId].fullName}
                                    </p>
                                    <p className="text-[10px] opacity-60 uppercase font-black tracking-widest truncate">
                                      {attachmentData[msg.attachmentId].gameTitle || attachmentData[msg.attachmentId].role || 'View Profile'}
                                    </p>
                                  </div>
                                </div>
                              </Link>
                            ) : (
                              <div className="animate-pulse flex items-center gap-3 p-3 rounded-xl bg-white/5 border border-white/10">
                                <div className="w-10 h-10 rounded-lg bg-white/10" />
                                <div className="flex-1 space-y-2">
                                  <div className="h-3 bg-white/10 rounded w-3/4" />
                                  <div className="h-2 bg-white/10 rounded w-1/2" />
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          msg.text
                        )}
                      </div>
                      {msg.timestamp && (
                        <p className="text-[10px] font-bold text-white/20 uppercase tracking-widest px-1">
                          {safeFormat(msg.timestamp.toDate ? msg.timestamp.toDate() : msg.timestamp, 'HH:mm')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Area */}
            <form onSubmit={handleSendMessage} className="p-6 border-t border-white/5 relative">
              {showEmojiPicker && (
                <div className="absolute bottom-full left-6 mb-4 z-50">
                  <EmojiPicker onEmojiClick={onEmojiClick} theme={Theme.DARK} />
                </div>
              )}

              <div className="flex items-center gap-4 bg-white/5 border border-white/10 rounded-2xl p-2 pl-4">
                <div className="flex items-center gap-2 text-white/20 relative">
                  <div className="relative">
                    <button 
                      type="button" 
                      onClick={() => setShowAttachmentMenu(!showAttachmentMenu)}
                      className="p-2 hover:text-white transition-colors"
                    >
                      <Paperclip className="w-5 h-5" />
                    </button>
                    <AnimatePresence>
                      {showAttachmentMenu && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.95, y: -10 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.95, y: -10 }}
                          className="absolute left-0 bottom-full mb-2 w-48 bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl z-50 overflow-hidden"
                        >
                          <button 
                            type="button"
                            onClick={() => { setShowSearchModal('tournaments'); setShowAttachmentMenu(false); }}
                            className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                          >
                            <Trophy className="w-4 h-4 text-emerald-500" />
                            Tournaments
                          </button>
                          <button 
                            type="button"
                            onClick={() => { setShowSearchModal('organizations'); setShowAttachmentMenu(false); }}
                            className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                          >
                            <Building2 className="w-4 h-4 text-blue-500" />
                            Organizations
                          </button>
                          <button 
                            type="button"
                            onClick={() => { setShowSearchModal('users'); setShowAttachmentMenu(false); }}
                            className="w-full flex items-center gap-3 px-4 py-3 text-sm text-white hover:bg-white/5 transition-colors"
                          >
                            <UserPlus className="w-4 h-4 text-purple-500" />
                            Users
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  <button 
                    type="button" 
                    onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                    className="p-2 hover:text-white transition-colors"
                  >
                    <Smile className="w-5 h-5" />
                  </button>
                </div>
                <input 
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Type your message..."
                  className="flex-1 bg-transparent border-none focus:outline-none text-sm py-2"
                />
                <button 
                  type="submit"
                  disabled={!newMessage.trim()}
                  className="w-10 h-10 bg-emerald-500 text-black rounded-xl flex items-center justify-center hover:bg-emerald-400 transition-all disabled:opacity-50 disabled:hover:bg-emerald-500"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>

            {/* Search Modal */}
            <AnimatePresence>
              {showSearchModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="w-full max-w-md bg-[#0a0a0a] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl"
                  >
                    <div className="p-6 border-b border-white/5 flex items-center justify-between">
                      <h3 className="text-xl font-black uppercase tracking-tighter flex items-center gap-2">
                        {showSearchModal === 'tournaments' && <Trophy className="w-5 h-5 text-emerald-500" />}
                        {showSearchModal === 'organizations' && <Building2 className="w-5 h-5 text-blue-500" />}
                        {showSearchModal === 'users' && <UserPlus className="w-5 h-5 text-purple-500" />}
                        Search {showSearchModal.charAt(0).toUpperCase() + showSearchModal.slice(1)}
                      </h3>
                      <button 
                        onClick={() => { setShowSearchModal(null); setSearchModalQuery(''); setSearchResults([]); }}
                        className="p-2 hover:bg-white/5 rounded-xl text-white/40 transition-colors"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                    <div className="p-6 space-y-6">
                      <div className="relative">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20" />
                        <input 
                          type="text"
                          placeholder={`Search ${showSearchModal}...`}
                          value={searchModalQuery}
                          onChange={(e) => handleSearchModal(e.target.value)}
                          className="w-full bg-white/5 border border-white/10 rounded-xl pl-12 pr-4 py-3 text-sm focus:outline-none focus:border-emerald-500/50 transition-all"
                          autoFocus
                        />
                      </div>

                      <div className="space-y-2 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                        {searching ? (
                          <div className="py-10 text-center text-white/20 text-xs font-bold uppercase tracking-widest">Searching...</div>
                        ) : searchResults.length > 0 ? (
                          searchResults.map((item: any) => (
                            <button
                              key={item.id}
                              onClick={() => {
                                const typeMap: Record<string, 'tournament' | 'organization' | 'user'> = {
                                  'tournaments': 'tournament',
                                  'organizations': 'organization',
                                  'users': 'user'
                                };
                                handleSendMessage(null as any, typeMap[showSearchModal!] || 'text', item.id);
                                setShowSearchModal(null);
                                setSearchModalQuery('');
                                setSearchResults([]);
                              }}
                              className="w-full flex items-center gap-4 p-3 rounded-2xl hover:bg-white/5 transition-all group text-left"
                            >
                              <img 
                                src={
                                  showSearchModal === 'tournaments' && item.gameTitle?.toLowerCase().includes('free fire')
                                    ? 'https://i.postimg.cc/4xWm8GH3/ff-icon.webp'
                                    : (item.logo || item.avatar || item.image || `https://api.dicebear.com/7.x/avataaars/svg?seed=${item.id}`)
                                }
                                alt=""
                                className="w-10 h-10 rounded-xl object-cover border border-white/10"
                                referrerPolicy="no-referrer"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-white truncate group-hover:text-emerald-500 transition-colors">
                                  {item.name || item.username || item.fullName}
                                </p>
                                <p className="text-[10px] text-white/40 uppercase font-black tracking-widest">
                                  {item.gameTitle || item.role || item.description?.slice(0, 30) || 'Click to share'}
                                </p>
                              </div>
                            </button>
                          ))
                        ) : searchModalQuery ? (
                          <div className="py-10 text-center text-white/20 text-xs font-bold uppercase tracking-widest">No results found</div>
                        ) : (
                          <div className="py-10 text-center text-white/20 text-xs font-bold uppercase tracking-widest italic">Start typing to search...</div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-6">
            <div className="w-24 h-24 bg-white/5 rounded-[40px] flex items-center justify-center text-white/10">
              <MessageSquare className="w-12 h-12" />
            </div>
            <div className="space-y-2">
              <h2 className="text-3xl font-black tracking-tighter">Your Messages</h2>
              <p className="text-white/40 max-w-xs mx-auto">Select a conversation from the sidebar or start a new one from a player's profile.</p>
            </div>
            <button 
              onClick={() => navigate('/leaderboard')}
              className="px-8 py-3 bg-white/5 text-white font-black rounded-xl border border-white/10 hover:bg-white/10 transition-all"
            >
              Find Players
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Messages;
