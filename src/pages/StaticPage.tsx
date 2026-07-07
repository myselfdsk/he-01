import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { collection, query, where, getDocs, getDoc, doc, limit } from 'firebase/firestore';
import { db } from '../firebase';
import { Page, BuilderBlock } from '../types';
import { ChevronLeft, Clock, Shield, FileText, AlertCircle } from 'lucide-react';
import { motion } from 'motion/react';

function blockToHtml(block: BuilderBlock): string {
  switch (block.type) {
    case 'heading':
      return `<${'h' + (block.props.level || 2)} style="text-align:${block.props.textAlign || 'left'};color:${block.props.color || '#ffffff'};font-size:${block.props.fontSize || '2rem'};font-weight:${block.props.fontWeight || 'bold'}">${block.props.text || ''}</${'h' + (block.props.level || 2)}>`;
    case 'paragraph':
      return `<p style="text-align:${block.props.textAlign || 'left'};color:${block.props.color || '#94a3b8'};font-size:${block.props.fontSize || '1rem'}">${block.props.text || ''}</p>`;
    case 'button':
      return `<div style="text-align:${block.props.textAlign || 'center'}"><a href="${block.props.url || '#'}" style="display:inline-block;padding:16px 32px;background:${block.props.variant === 'primary' ? '#10b981' : 'rgba(255,255,255,0.1)'};color:${block.props.variant === 'primary' ? '#000' : '#fff'};border-radius:12px;font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:0.1em;text-decoration:none">${block.props.text || 'Button'}</a></div>`;
    case 'image':
      return `<figure><img src="${block.props.src || ''}" alt="${block.props.alt || ''}" style="width:100%;border-radius:12px;object-fit:${block.props.objectFit || 'cover'};max-height:400px" />${block.props.caption ? `<figcaption style="text-align:center;font-size:12px;color:rgba(255,255,255,0.4)">${block.props.caption}</figcaption>` : ''}</figure>`;
    case 'divider':
      return `<hr style="border-color:${block.props.color || 'rgba(255,255,255,0.125)'};border-style:${block.props.style || 'solid'}" />`;
    case 'spacer':
      return `<div style="height:${block.props.height || '40px'}"></div>`;
    case 'template':
      return (block.children || []).map(c => blockToHtml(c)).join('\n');
    default:
      return '';
  }
}

const StaticPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const previewPageId = searchParams.get('pageId');
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchPage = async () => {
      if (!slug && !previewPageId) return;
      setLoading(true);
      try {
        // If pageId query param is provided, fetch by ID directly (preview mode - bypasses status check)
        if (previewPageId) {
          const snap = await getDoc(doc(db, 'pages', previewPageId));
          if (snap.exists()) {
            setPage({ id: snap.id, ...snap.data() } as Page);
          } else {
            setError('Page not found');
          }
        } else if (slug) {
          const q = query(
            collection(db, 'pages'),
            where('slug', '==', slug),
            limit(1)
          );
          const snapshot = await getDocs(q);
          if (!snapshot.empty) {
            const pageData = snapshot.docs[0].data();
            if (pageData.status === 'published') {
              setPage({ id: snapshot.docs[0].id, ...pageData } as Page);
            } else {
              setError('Page not found');
            }
          } else {
            setError('Page not found');
          }
        }
      } catch (err) {
        console.error('Error fetching page:', err);
        setError('Failed to load page');
      } finally {
        setLoading(false);
      }
    };

    fetchPage();
  }, [slug, previewPageId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin" />
          <p className="text-white/40 font-bold uppercase tracking-widest text-xs">Loading Content...</p>
        </div>
      </div>
    );
  }

  if (error || !page) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-6">
        <div className="max-w-md w-full text-center space-y-6">
          <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mx-auto">
            <AlertCircle className="w-10 h-10 text-red-500" />
          </div>
          <div className="space-y-2">
            <h1 className="text-3xl font-black uppercase tracking-tighter">404 - Not Found</h1>
            <p className="text-white/40 font-medium">The page you are looking for doesn't exist or has been moved.</p>
          </div>
          <Link 
            to="/"
            className="inline-flex items-center gap-2 px-6 py-3 bg-white text-black font-black uppercase tracking-widest text-xs rounded-xl hover:bg-emerald-500 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-emerald-500/30 flex flex-col">
      {/* Site Header */}
      {page.useHeader && (
        <header className="border-b border-white/5 bg-[#0a0a0a]/80 backdrop-blur-lg sticky top-0 z-50">
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
            <Link to="/" className="text-lg font-black uppercase tracking-tighter hover:text-emerald-500 transition-colors">
              HawkEye Esports
            </Link>
            <nav className="flex items-center gap-6">
              <Link to="/" className="text-xs font-bold uppercase tracking-widest text-white/40 hover:text-white transition-colors">Home</Link>
              <Link to="/tournaments" className="text-xs font-bold uppercase tracking-widest text-white/40 hover:text-white transition-colors">Tournaments</Link>
              <Link to="/leaderboard" className="text-xs font-bold uppercase tracking-widest text-white/40 hover:text-white transition-colors">Leaderboard</Link>
            </nav>
          </div>
        </header>
      )}

      {/* Hero Section */}
      <div className="relative h-[40vh] min-h-[300px] flex items-center justify-center overflow-hidden border-b border-white/5">
        <div className="absolute inset-0 bg-gradient-to-b from-emerald-500/10 to-transparent opacity-50" />
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-20" />
        
        <div className="relative z-10 max-w-4xl w-full px-6 text-center space-y-4">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-[10px] font-black text-emerald-500 uppercase tracking-widest"
          >
            <FileText className="w-3 h-3" />
            Official Page
          </motion.div>
          
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-5xl md:text-7xl font-black uppercase tracking-tighter leading-none"
          >
            {page.title}
          </motion.h1>
          
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="flex items-center justify-center gap-6 text-white/40 text-xs font-bold uppercase tracking-widest"
          >
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4" />
              Last Updated: {page.updatedAt && typeof page.updatedAt === 'object' && 'toDate' in page.updatedAt ? (page.updatedAt as any).toDate().toLocaleDateString() : new Date(page.updatedAt).toLocaleDateString()}
            </div>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4" />
              Verified Content
            </div>
          </motion.div>
        </div>
      </div>

      {/* Content Section */}
      <div className="max-w-4xl mx-auto px-6 py-20 flex-1">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="space-y-6 mb-20"
        >
          {page.content ? (
            <div dangerouslySetInnerHTML={{ __html: page.content }} />
          ) : page.blocks && page.blocks.length > 0 ? (
            <div dangerouslySetInnerHTML={{ __html: page.blocks.map(b => blockToHtml(b)).join('\n') }} />
          ) : (
            <p className="text-white/40 text-center text-sm">No content</p>
          )}
        </motion.div>
      </div>

      {/* Site Footer */}
      {page.useFooter && (
        <footer className="border-t border-white/5 bg-[#0a0a0a] py-12">
          <div className="max-w-7xl mx-auto px-6">
            <div className="flex flex-col md:flex-row items-center justify-between gap-6">
              <Link to="/" className="text-lg font-black uppercase tracking-tighter hover:text-emerald-500 transition-colors">
                HawkEye Esports
              </Link>
              <p className="text-xs text-white/30 font-medium">
                &copy; {new Date().getFullYear()} HawkEye Esports. All rights reserved.
              </p>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};

export default StaticPage;
