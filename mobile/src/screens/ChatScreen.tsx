/**
 * Chat Screen
 * Secure messaging interface with end-to-end encryption
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
  Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRoute, useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { useSelector, useDispatch } from 'react-redux';

import { apiService, Message, DecryptMessageResponse } from '../services/api';
import { bleManager } from '../services/bluetooth';
import { MessageBubble } from '../components/MessageBubble';
import { TypingIndicator } from '../components/TypingIndicator';
import { SecurityModeIndicator } from '../components/SecurityModeIndicator';
import { LoadingOverlay } from '../components/LoadingOverlay';
import { 
  sendMessage, 
  loadMessages, 
  decryptMessage,
  markMessageAsRead,
  setTypingStatus 
} from '../store/chatSlice';
import { RootState } from '../store';

interface ChatScreenProps {
  route: {
    params: {
      contactId: string;
      contactName: string;
      contactPublicKey: string;
    };
  };
}

const { height: screenHeight } = Dimensions.get('window');

export const ChatScreen: React.FC<ChatScreenProps> = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const dispatch = useDispatch();
  const insets = useSafeAreaInsets();
  
  const { contactId, contactName, contactPublicKey } = route.params as any;

  // State
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [securityMode, setSecurityMode] = useState<'strict' | 'temporary' | 'development'>('strict');
  const [isDecrypting, setIsDecrypting] = useState<Set<string>>(new Set());
  
  // Refs
  const flatListRef = useRef<FlatList>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout>();

  // Redux state
  const { 
    messages, 
    isTyping, 
    typingUsers,
    securityMode: globalSecurityMode 
  } = useSelector((state: RootState) => state.chat);
  const { currentUser } = useSelector((state: RootState) => state.auth);

  const conversationId = `${currentUser?.id}_${contactId}`.split('').sort().join('');
  const conversationMessages = messages[conversationId] || [];

  useEffect(() => {
    loadConversationMessages();
    setSecurityMode(globalSecurityMode);
    
    // Set up navigation header
    navigation.setOptions({
      title: contactName,
      headerRight: () => (
        <TouchableOpacity 
          style={styles.headerButton}
          onPress={showSecurityOptions}
        >
          <SecurityModeIndicator mode={securityMode} />
        </TouchableOpacity>
      ),
    });

    return () => {
      // Clear typing timeout on unmount
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [contactId, contactName]);

  const loadConversationMessages = async () => {
    try {
      setIsLoading(true);
      await dispatch(loadMessages(conversationId) as any);
    } catch (error) {
      console.error('Failed to load messages:', error);
      Alert.alert('Error', 'Failed to load conversation history');
    } finally {
      setIsLoading(false);
    }
  };

  const showSecurityOptions = () => {
    Alert.alert(
      'Security Mode',
      'Choose how messages should be handled:',
      [
        {
          text: 'Strict (Hardware Only)',
          onPress: () => changeSecurityMode('strict'),
        },
        {
          text: 'Temporary Display',
          onPress: () => changeSecurityMode('temporary'),
        },
        {
          text: 'Development Mode',
          onPress: () => changeSecurityMode('development'),
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  const changeSecurityMode = async (mode: 'strict' | 'temporary' | 'development') => {
    try {
      if (bleManager.isConnected()) {
        await bleManager.setSecurityMode(mode);
      } else {
        await apiService.setSecurityMode(mode);
      }
      setSecurityMode(mode);
      Alert.alert(
        'Security Mode Changed',
        `Messages will now use ${mode} mode.`,
      );
    } catch (error) {
      console.error('Failed to change security mode:', error);
      Alert.alert('Error', 'Failed to change security mode');
    }
  };

  const handleSendMessage = async () => {
    if (!message.trim() || isSending) return;

    const messageText = message.trim();
    setMessage('');
    setIsSending(true);

    try {
      await dispatch(sendMessage({
        recipientId: contactId,
        message: messageText,
        recipientPublicKey: contactPublicKey,
        conversationId,
      }) as any);

      // Scroll to bottom
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } catch (error) {
      console.error('Failed to send message:', error);
      Alert.alert('Error', 'Failed to send message');
      setMessage(messageText); // Restore message
    } finally {
      setIsSending(false);
    }
  };

  const handleDecryptMessage = async (messageId: string, encryptedData: any) => {
    if (isDecrypting.has(messageId)) return;

    setIsDecrypting(prev => new Set([...prev, messageId]));

    try {
      const response: DecryptMessageResponse = await dispatch(decryptMessage({
        messageId,
        encryptedData,
        securityMode,
      }) as any);

      if (response.displayed_on_hardware) {
        Alert.alert(
          'Message Displayed',
          'The message has been displayed securely on your hardware device.',
          [{ text: 'OK' }]
        );
      }

      if (response.plaintext) {
        // Mark message as read
        dispatch(markMessageAsRead(messageId));
        
        // Auto-clear in temporary mode
        if (securityMode === 'temporary') {
          setTimeout(() => {
            // Clear the plaintext from the message
            // This would be handled in the Redux store
          }, 10000);
        }
      }
    } catch (error) {
      console.error('Failed to decrypt message:', error);
      Alert.alert('Error', 'Failed to decrypt message');
    } finally {
      setIsDecrypting(prev => {
        const newSet = new Set(prev);
        newSet.delete(messageId);
        return newSet;
      });
    }
  };

  const handleTyping = (text: string) => {
    setMessage(text);

    // Send typing indicator
    if (!isTyping && text.length > 0) {
      dispatch(setTypingStatus({ conversationId, isTyping: true }));
    }

    // Clear previous timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Set new timeout to stop typing indicator
    typingTimeoutRef.current = setTimeout(() => {
      dispatch(setTypingStatus({ conversationId, isTyping: false }));
    }, 3000);
  };

  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    const isOwn = item.senderId === currentUser?.id;
    const showAvatar = !isOwn && (index === 0 || 
      conversationMessages[index - 1]?.senderId !== item.senderId);

    return (
      <MessageBubble
        message={item}
        isOwn={isOwn}
        showAvatar={showAvatar}
        securityMode={securityMode}
        onDecrypt={() => handleDecryptMessage(item.id, item.content)}
        isDecrypting={isDecrypting.has(item.id)}
      />
    );
  };

  const renderTypingIndicator = () => {
    if (typingUsers[conversationId]?.length > 0) {
      return <TypingIndicator users={typingUsers[conversationId]} />;
    }
    return null;
  };

  if (isLoading) {
    return <LoadingOverlay message="Loading conversation..." />;
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <View style={styles.container}>
        {/* Messages List */}
        <FlatList
          ref={flatListRef}
          data={conversationMessages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          style={styles.messagesList}
          contentContainerStyle={styles.messagesContainer}
          onContentSizeChange={() => {
            flatListRef.current?.scrollToEnd({ animated: false });
          }}
          showsVerticalScrollIndicator={false}
        />

        {/* Typing Indicator */}
        {renderTypingIndicator()}

        {/* Input Area */}
        <View style={[styles.inputContainer, { paddingBottom: insets.bottom }]}>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.textInput}
              value={message}
              onChangeText={handleTyping}
              placeholder="Type a secure message..."
              placeholderTextColor="#666"
              multiline
              maxLength={1000}
              editable={!isSending}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                (!message.trim() || isSending) && styles.sendButtonDisabled,
              ]}
              onPress={handleSendMessage}
              disabled={!message.trim() || isSending}
            >
              {isSending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Icon name="send" size={20} color="#fff" />
              )}
            </TouchableOpacity>
          </View>

          {/* Security Mode Indicator */}
          <View style={styles.securityInfo}>
            <SecurityModeIndicator mode={securityMode} showLabel />
            <Text style={styles.encryptionText}>
              End-to-end encrypted
            </Text>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  headerButton: {
    marginRight: 16,
  },
  messagesList: {
    flex: 1,
  },
  messagesContainer: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  inputContainer: {
    backgroundColor: '#1a1a1a',
    borderTopWidth: 1,
    borderTopColor: '#333',
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  textInput: {
    flex: 1,
    backgroundColor: '#2a2a2a',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: '#fff',
    fontSize: 16,
    maxHeight: 100,
    marginRight: 8,
  },
  sendButton: {
    backgroundColor: '#007AFF',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#333',
  },
  securityInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingBottom: 8,
  },
  encryptionText: {
    color: '#666',
    fontSize: 12,
  },
});

export default ChatScreen;