import Markdown from 'react-native-markdown-display';
import { Alert, Linking } from 'react-native';
import { useLanguage } from './Language';

export default function MarkdownContent({ content }: { content: string }) {
  const { t } = useLanguage();
  return <Markdown
    onLinkPress={url => {
      if (/^(https?:|mailto:)/i.test(url)) void Linking.openURL(url).catch(() => Alert.alert(t('Error'), t('Mobile.p31')));
      return false;
    }}
    style={{
      body: { color: '#e4e4e7', fontSize: 16, lineHeight: 26 },
      strong: { fontWeight: 'bold', color: '#fafafa' },
      em: { fontStyle: 'italic', color: '#e4e4e7' },
      heading1: { fontSize: 28, lineHeight: 36, fontWeight: 'bold', color: '#fafafa', marginTop: 16, marginBottom: 12 },
      heading2: { fontSize: 23, lineHeight: 32, fontWeight: 'bold', color: '#fafafa', marginTop: 16, marginBottom: 10 },
      heading3: { fontSize: 20, lineHeight: 28, fontWeight: 'bold', color: '#fafafa' },
      link: { color: '#fb7185' },
      blockquote: { backgroundColor: '#18181b', borderLeftColor: '#f43f5e', padding: 12 },
      fence: { backgroundColor: '#18181b', color: '#e4e4e7', borderColor: '#3f3f46', fontSize: 13 },
      code_inline: { backgroundColor: '#27272a', color: '#fda4af' },
      table: { borderColor: '#3f3f46' }, th: { backgroundColor: '#27272a', padding: 6 }, td: { padding: 6 },
      hr: { backgroundColor: '#3f3f46' },
    }}
  >{content}</Markdown>;
}
