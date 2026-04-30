/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { 
  Camera, 
  ChefHat,
  Clock,
  History,
  Mic, 
  MicOff, 
  Plus, 
  Send, 
  Upload, 
  X,
  Volume2,
  VolumeX,
  RotateCcw,
  Printer,
  ExternalLink,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Terminal,
  AlertCircle,
  Bug
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useState, useRef, useEffect, ChangeEvent } from "react";

// Types
interface Message {
  role: 'user' | 'assistant';
  content: string;
  image?: string;
  isRecipe?: boolean;
  timestamp: number;
}

interface LogEntry {
  id: string;
  timestamp: number;
  type: 'request' | 'response' | 'error';
  content: string;
  analysis?: string;
  usage?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  sessionStats?: {
    count: number;
  };
}

interface Preferences {
  vegan: boolean;
  vegetarian: boolean;
  lactoseFree: boolean;
  nutFree: boolean;
  custom: string[];
}

interface SavedRecipe {
  id: string;
  title: string;
  content: string;
  timestamp: number;
}

interface IngredientHistory {
  id: string;
  image?: string;
  analysis: string;
  timestamp: number;
}

interface VoiceSettings {
  rate: number;
  pitch: number;
  voiceURI?: string;
}

const DISH_IMAGES = [
  "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1476224203421-9ac39bcb3327?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1473093226795-af9932fe5856?auto=format&fit=crop&q=80&w=800"
];

export default function App() {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: "Привет! Я ваш ИИ-Кулинар. Сфотографируйте продукты или загрузите фото, и я предложу вам идеальный рецепт с расчетом калорий!", timestamp: Date.now() }
  ]);
  const [input, setInput] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);
  const [activeRecipe, setActiveRecipe] = useState<Message | null>(null);
  const [activeRecipeTab, setActiveRecipeTab] = useState<'analysis' | 'recipe1' | 'recipe2'>('analysis');
  const [currentDishImageIndex, setCurrentDishImageIndex] = useState(0);
  const [hasNewMessage, setHasNewMessage] = useState(false);
  const [isScrolledToBottom, setIsScrolledToBottom] = useState(true);
  
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [showDebug, setShowDebug] = useState(false);
  
  const [prefs, setPrefs] = useState<Preferences>({
    vegan: false,
    vegetarian: false,
    lactoseFree: false,
    nutFree: false,
    custom: []
  });

  const [savedRecipes, setSavedRecipes] = useState<SavedRecipe[]>(() => {
    const saved = localStorage.getItem('savedRecipes');
    return saved ? JSON.parse(saved) : [];
  });

  const [ingredientHistory, setIngredientHistory] = useState<IngredientHistory[]>(() => {
    const saved = localStorage.getItem('ingredientHistory');
    return saved ? JSON.parse(saved) : [];
  });

  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => {
    const saved = localStorage.getItem('voiceSettings');
    return saved ? JSON.parse(saved) : { rate: 1, pitch: 1 };
  });

  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [tempCustomPref, setTempCustomPref] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  const checkHealth = async () => {
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      if (data.hasKey) {
        addLog('request', "Серверная проверка пройдена", "Backend подключен, ключ OPENAI_API_KEY активен.", {
          sessionStats: { count: data.sessionRequests }
        });
      } else {
        addLog('error', "Серверная проверка: Ключ отсутствует", "Сервер запущен, но переменная OPENAI_API_KEY не найдена на бэкенде. Пожалуйста, добавьте её в настройки приложения (Secrets).");
      }
    } catch (e) {
      addLog('error', "Не удалось связаться с бэкендом", "Сервер не отвечает по адресу /api/health. Проверьте запуск server.ts.");
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  useEffect(() => {
    localStorage.setItem('savedRecipes', JSON.stringify(savedRecipes));
  }, [savedRecipes]);

  useEffect(() => {
    localStorage.setItem('ingredientHistory', JSON.stringify(ingredientHistory));
  }, [ingredientHistory]);

  useEffect(() => {
    localStorage.setItem('voiceSettings', JSON.stringify(voiceSettings));
  }, [voiceSettings]);

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      setHasNewMessage(false);
    }
  };

  useEffect(() => {
    const scrollContainer = scrollRef.current;
    if (!scrollContainer) return;

    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
      const isBottom = scrollHeight - scrollTop - clientHeight < 50;
      setIsScrolledToBottom(isBottom);
      if (isBottom) setHasNewMessage(false);
    };

    scrollContainer.addEventListener('scroll', handleScroll);
    return () => scrollContainer.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (isScrolledToBottom) {
      scrollToBottom();
    } else {
      setHasNewMessage(true);
    }
  }, [messages, isScrolledToBottom]);

  useEffect(() => {
    // Scroll to bottom when messages change
    if (isScrolledToBottom) {
      scrollToBottom();
    }
  }, [messages]);

  useEffect(() => {
    // Setup STT
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.lang = 'ru-RU';
      recognitionRef.current.interimResults = false;

      recognitionRef.current.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setInput(transcript);
        setIsListening(false);
      };

      recognitionRef.current.onerror = () => setIsListening(false);
      recognitionRef.current.onend = () => setIsListening(false);
    }

    // Setup TTS
    synthRef.current = window.speechSynthesis;
    const loadVoices = () => {
      const voices = synthRef.current?.getVoices() || [];
      const ruVoices = voices.filter(v => v.lang.includes('ru'));
      setAvailableVoices(ruVoices.length > 0 ? ruVoices : voices);
    };

    loadVoices();
    if (synthRef.current?.onvoiceschanged !== undefined) {
      synthRef.current.onvoiceschanged = loadVoices;
    }

    return () => {
      if (recognitionRef.current) recognitionRef.current.stop();
      if (synthRef.current) synthRef.current.cancel();
    };
  }, []);

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
    } else {
      try {
        recognitionRef.current?.start();
        setIsListening(true);
      } catch (err) {
        console.error("Speech recognition error:", err);
      }
    }
  };

  const addLog = (type: LogEntry['type'], content: string, analysis?: string, extras?: Partial<LogEntry>) => {
    const newLog: LogEntry = {
      id: Math.random().toString(36).substring(7),
      timestamp: Date.now(),
      type,
      content,
      analysis: analysis || (type === 'error' ? "Вероятная причина: Сбой сети или невалидный формат ответа от модели." : undefined),
      ...extras
    };
    setLogs(prev => [newLog, ...prev].slice(0, 50));
  };

  const callAIApi = async (contents: any) => {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents })
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Ошибка сервера при вызове ИИ');
    }
    return await response.json();
  };

  const speakText = (text: string) => {
    if (!synthRef.current) return;
    synthRef.current.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ru-RU';
    utterance.rate = voiceSettings.rate;
    utterance.pitch = voiceSettings.pitch;
    
    if (voiceSettings.voiceURI) {
      const voice = availableVoices.find(v => v.voiceURI === voiceSettings.voiceURI);
      if (voice) utterance.voice = voice;
    }

    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    synthRef.current.speak(utterance);
  };

  const stopSpeaking = () => {
    synthRef.current?.cancel();
    setIsSpeaking(false);
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        analyzeImage(base64);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleUrlUpload = () => {
    const url = prompt("Введите ссылку на фотографию продуктов:");
    if (url) {
      analyzeImage(url);
    }
  };

  const analyzeImage = async (base64OrUrl: string) => {
    setIsAnalyzing(true);
    setMessages(prev => [...prev, { role: 'user', content: "Анализирую это фото...", image: base64OrUrl }]);

    addLog('request', "Отправка изображения на анализ (vision-модель)");

    try {
      const promptText = `
        Пожалуйста, проанализируй фото и предложи рецепты.
        Учти предпочтения:
        ${prefs.vegan ? '- Веган' : ''}
        ${prefs.vegetarian ? '- Вегетарианец' : ''}
        ${prefs.lactoseFree ? '- Без лактозы' : ''}
        ${prefs.nutFree ? '- Без орехов' : ''}
        ${prefs.custom.map(p => `- ${p}`).join('\n')}
      `;

      let parts: any[] = [{ text: promptText }];

      if (base64OrUrl.startsWith('data:')) {
        const [mime, data] = base64OrUrl.split(';base64,');
        parts.push({
          inlineData: {
            mimeType: mime.split(':')[1],
            data: data
          }
        });
      } else {
        parts[0].text += `\n\nПримечание: продукты находятся на фото по ссылке: ${base64OrUrl}`;
      }

      const response = await callAIApi([{ role: 'user', parts }]);

      const text = (response.text || "Извините, я не смог проанализировать изображение.").replace(/[*#_]/g, '');
      
      addLog('response', text, "Успешный ответ модели через бэкенд.", {
        usage: response.usage,
        sessionStats: { count: response.sessionRequests }
      });
      
      // Save to ingredient history
      const newEntry: IngredientHistory = {
        id: Date.now().toString(),
        image: base64OrUrl,
        analysis: text,
        timestamp: Date.now()
      };
      setIngredientHistory(prev => [newEntry, ...prev].slice(0, 20));

      const recipeMsg: Message = { 
        role: 'assistant', 
        content: text, 
        isRecipe: true,
        image: base64OrUrl,
        timestamp: Date.now()
      };
      setMessages(prev => [...prev, recipeMsg]);
      setActiveRecipe(recipeMsg);
      speakText(text);
    } catch (error: any) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      addLog('error', `Ошибка анализа: ${errorMessage}`, "Сервер не смог обработать изображение. Проверьте валидность API ключа в Secrets и системные логи сервера.");
      setMessages(prev => [...prev, { role: 'assistant', content: "Произошла ошибка при анализе. Попробуйте еще раз.", timestamp: Date.now() }]);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const sendMessage = async () => {
    if (!input.trim()) return;

    const userMessage = input;
    setInput("");
    const newMsg: Message = { role: 'user', content: userMessage, timestamp: Date.now() };
    setMessages(prev => [...prev, newMsg]);

    addLog('request', `Запрос пользователя: ${userMessage}`);

    try {
      const response = await callAIApi([{ 
        role: 'user', 
        parts: [{ text: `Пользователь: ${userMessage}. Учитывай предпочтения: ${JSON.stringify(prefs)}` }] 
      }]);

      const text = (response.text || "Я не совсем понял ваш вопрос.").replace(/[*#_]/g, '');
      const isRecipe = text.includes('[РЕЦЕПТ 1]');
      
      addLog('response', text, isRecipe ? "Бэкенд вернул рецепты." : "Бэкенд вернул ответ на вопрос.", {
        usage: response.usage,
        sessionStats: { count: response.sessionRequests }
      });

      const assistantMsg: Message = { 
        role: 'assistant', 
        content: text, 
        isRecipe,
        timestamp: Date.now() 
      };
      setMessages(prev => [...prev, assistantMsg]);
      if (isRecipe) {
        setActiveRecipe(assistantMsg);
        setActiveRecipeTab('analysis');
      } else {
        speakText(text);
      }
    } catch (error: any) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      addLog('error', `Ошибка чата: ${errorMessage}`, "Не удалось получить ответ от OpenAI. Вероятные причины: неверный API-ключ, превышение квот (проверьте баланс платформы) или ошибка в формате промпта.");
      setMessages(prev => [...prev, { role: 'assistant', content: "Что-то пошло не так.", timestamp: Date.now() }]);
    }
  };

  const addCustomPref = () => {
    if (tempCustomPref.trim()) {
      setPrefs(prev => ({ ...prev, custom: [...prev.custom, tempCustomPref.trim()] }));
      setTempCustomPref("");
    }
  };

  const removeCustomPref = (index: number) => {
    setPrefs(prev => ({ ...prev, custom: prev.custom.filter((_, i) => i !== index) }));
  };

  const parseRecipeContent = (content: string) => {
    const analysis = content.split('[РЕЦЕПТ 1]')[0].replace('[АНАЛИЗ]', '').trim();
    const recipe1Full = content.split('[РЕЦЕПТ 1]')[1]?.split('[РЕЦЕПТ 2]')[0] || "";
    const recipe2Full = content.split('[РЕЦЕПТ 2]')[1] || "";

    const [recipe1Raw, serving1] = recipe1Full.split('[ПОДАЧА 1]');
    const [recipe2Raw, serving2] = recipe2Full.split('[ПОДАЧА 2]');

    const title1 = recipe1Raw?.trim().split('\n')[0] || "Рецепт 1";
    const title2 = recipe2Raw?.trim().split('\n')[0] || "Рецепт 2";

    return {
      analysis: analysis || content,
      title1,
      recipe1: recipe1Raw?.trim(),
      serving1: serving1?.trim(),
      title2,
      recipe2: recipe2Raw?.trim(),
      serving2: serving2?.trim()
    };
  };

  useEffect(() => {
    if (activeRecipe) {
      const parsed = parseRecipeContent(activeRecipe.content);
      let textToSpeak = "";
      if (activeRecipeTab === 'analysis') textToSpeak = `Анализ продуктов: ${parsed.analysis}`;
      else if (activeRecipeTab === 'recipe1') textToSpeak = parsed.recipe1 || "";
      else if (activeRecipeTab === 'recipe2') textToSpeak = parsed.recipe2 || "";
      
      if (textToSpeak) speakText(textToSpeak);
    }
  }, [activeRecipeTab, activeRecipe]);

  const handlePrint = () => {
    window.print();
  };

  const saveRecipe = (msg: Message) => {
    const title = msg.content.split('\n')[0].substring(0, 50);
    const newRecipe: SavedRecipe = {
      id: Date.now().toString(),
      title: title || "Рецепт",
      content: msg.content,
      timestamp: Date.now()
    };
    setSavedRecipes(prev => [newRecipe, ...prev]);
  };

  const deleteSavedRecipe = (id: string) => {
    setSavedRecipes(prev => prev.filter(r => r.id !== id));
  };

  const selectFromHistory = (item: IngredientHistory) => {
    const msg: Message = { 
      role: 'assistant', 
      content: item.analysis,
      image: item.image,
      isRecipe: true,
      timestamp: Date.now()
    };
    setMessages(prev => [...prev, msg]);
    setActiveRecipe(msg);
    setActiveRecipeTab('analysis');
    setShowHistory(false);
  };

  return (
    <div className="relative h-screen w-full flex flex-col items-center bg-[#FFF9F2] overflow-hidden">
      {/* Background with drift animation */}
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(circle_at_0%_0%,_#ffecd2_0%,_#fcb69f_100%)]">
        <div className="absolute top-[-50%] left-[-50%] w-[200%] h-[200%] bg-[radial-gradient(circle_at_center,_rgba(255,255,255,0.2)_0%,_transparent_50%)] animate-drift"></div>
      </div>

      {/* Recipe Fullscreen Overlay (Outside no-print containers) */}
      <AnimatePresence>
        {activeRecipe && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-0 md:p-4 bg-black/40 backdrop-blur-sm"
          >
            <div className="glass-panel w-full max-w-4xl h-full md:h-[90vh] flex flex-col overflow-hidden shadow-2xl border-primary/20 recipe-card-gradient relative print:shadow-none print:border-none print:h-auto print:max-w-none print:bg-white print:static">
              {/* Header */}
              <div className="p-4 border-b border-orange-100 flex justify-between items-center bg-white/80 no-print">
                <div className="flex items-center gap-2">
                  <ChefHat className="text-primary w-5 h-5" />
                  <h3 className="font-display font-bold text-stone-800 text-sm italic">Кулинарное Решение</h3>
                </div>
                <div className="flex gap-1">
                  <button 
                    onClick={handlePrint}
                    className="p-1.5 hover:bg-orange-50 rounded-lg text-stone-500 transition-colors"
                    title="Печать"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  <button 
                    onClick={() => { saveRecipe(activeRecipe); setActiveRecipe(null); }}
                    className="p-1.5 hover:bg-orange-50 rounded-lg text-primary transition-colors"
                    title="Запомнить"
                  >
                    <History className="w-4 h-4" />
                  </button>
                  <button 
                    onClick={() => setActiveRecipe(null)}
                    className="p-1.5 hover:bg-red-50 rounded-lg text-red-500 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Tab Bar Container */}
              <div className="flex border-b border-orange-100 px-4 bg-white/40 no-print overflow-x-auto">
                {(() => {
                  const parsed = parseRecipeContent(activeRecipe.content);
                  return [
                    { id: 'analysis', label: 'Продукты', title: 'Анализ ваших ингредиентов' },
                    { id: 'recipe1', label: 'Рецепт 1', title: parsed.title1 },
                    { id: 'recipe2', label: 'Рецепт 2', title: parsed.title2 }
                  ].map(tab => (
                    <button
                      key={tab.id}
                      title={tab.title}
                      onClick={() => setActiveRecipeTab(tab.id as any)}
                      className={`px-6 py-4 text-[10px] font-black uppercase tracking-widest transition-all relative whitespace-nowrap group ${
                        activeRecipeTab === tab.id ? 'text-primary' : 'text-stone-400 hover:text-primary/70'
                      }`}
                    >
                      <span className="relative z-10">{tab.label}</span>
                      {activeRecipeTab === tab.id ? (
                        <motion.div 
                          layoutId="activeTabUnderline"
                          className="absolute bottom-0 left-0 right-0 h-1 bg-primary rounded-t-full"
                        />
                      ) : (
                        <div className="absolute bottom-0 left-4 right-4 h-0.5 bg-primary/0 group-hover:bg-primary/20 transition-all rounded-t-full" />
                      )}
                    </button>
                  ));
                })()}
              </div>
              
              <div className="flex-1 overflow-y-auto p-6 md:p-10 print:overflow-visible print:p-0">
                <div className="max-w-prose mx-auto">
                {(() => {
                  const parsed = parseRecipeContent(activeRecipe.content);
                  
                  if (activeRecipeTab === 'analysis') {
                    return (
                      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                        {activeRecipe.image && (
                          <div className="relative group no-print">
                            <img 
                              src={activeRecipe.image} 
                              className="w-full h-48 md:h-72 object-cover rounded-3xl shadow-xl border-4 border-white transition-transform duration-500 group-hover:scale-[1.02]" 
                              alt="Ваши продукты"
                            />
                            <div className="absolute inset-0 rounded-3xl bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        )}
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center text-xl">🛒</div>
                          <h4 className="text-2xl font-display font-black text-stone-800">Состав корзины</h4>
                        </div>
                        <div className="text-stone-700 leading-relaxed text-lg whitespace-pre-wrap bg-white/40 p-6 rounded-2xl border border-white/60">
                          {parsed.analysis}
                        </div>
                      </motion.div>
                    );
                  }

                  const isRecipe1 = activeRecipeTab === 'recipe1';
                  const recipeText = isRecipe1 ? parsed.recipe1 : parsed.recipe2;
                  const servingText = isRecipe1 ? parsed.serving1 : parsed.serving2;
                  const recipeTitle = isRecipe1 ? parsed.title1 : parsed.title2;

                  return (
                    <motion.div 
                      key={activeRecipeTab}
                      initial={{ opacity: 0, x: 20 }} 
                      animate={{ opacity: 1, x: 0 }} 
                      className="space-y-8"
                    >
                      <h4 className="text-3xl font-display font-black text-stone-800 print:block hidden mb-6">{recipeTitle}</h4>

                      {/* Interactive Dish Image Carousel */}
                      <div className="relative h-64 md:h-80 rounded-3xl overflow-hidden shadow-2xl border-4 border-white group no-print">
                        <AnimatePresence mode="wait">
                          <motion.div
                            key={currentDishImageIndex}
                            initial={{ opacity: 0, scale: 1.1 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            transition={{ duration: 0.8, ease: "easeOut" }}
                            className="absolute inset-0"
                          >
                            <img 
                              src={DISH_IMAGES[currentDishImageIndex]} 
                              className="w-full h-full object-cover" 
                              alt={`Вариант подачи ${currentDishImageIndex + 1}`}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />
                          </motion.div>
                        </AnimatePresence>

                        <div className="absolute inset-0 flex flex-col justify-between p-6">
                          <div className="flex justify-between items-start">
                            <motion.div 
                              initial={{ opacity: 0, x: -20 }}
                              animate={{ opacity: 1, x: 0 }}
                              className="bg-white/90 backdrop-blur-md px-4 py-2 rounded-2xl border border-white shadow-lg"
                            >
                              <div className="flex items-center gap-2">
                                <ChefHat className="text-primary w-4 h-4" />
                                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-800">Презентация шеф-повара</span>
                              </div>
                            </motion.div>
                            <div className="flex gap-2">
                              {DISH_IMAGES.map((_, idx) => (
                                <button
                                  key={idx}
                                  onClick={() => setCurrentDishImageIndex(idx)}
                                  className={`w-2 h-2 rounded-full transition-all ${
                                    currentDishImageIndex === idx ? 'bg-primary w-6' : 'bg-white/50 hover:bg-white'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>

                          <div className="flex justify-between items-end">
                            <div className="max-w-[70%]">
                              <h5 className="text-white font-display font-black text-xl md:text-2xl drop-shadow-lg leading-tight uppercase italic tracking-tight">
                                {recipeTitle}
                              </h5>
                              <p className="text-white/80 text-[10px] font-bold uppercase tracking-widest mt-1">Визуализация готового блюда</p>
                            </div>
                            <div className="flex gap-2">
                              <button 
                                onClick={() => setCurrentDishImageIndex((prev) => (prev - 1 + DISH_IMAGES.length) % DISH_IMAGES.length)}
                                className="p-3 bg-white/20 hover:bg-white/40 backdrop-blur-xl rounded-2xl text-white transition-all active:scale-90 border border-white/30"
                              >
                                <ChevronLeft size={20} />
                              </button>
                              <button 
                                onClick={() => setCurrentDishImageIndex((prev) => (prev + 1) % DISH_IMAGES.length)}
                                className="p-3 bg-primary hover:bg-orange-600 rounded-2xl text-white transition-all active:scale-95 shadow-xl"
                              >
                                <ChevronRight size={20} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="prose prose-stone max-w-none">
                        <div className="text-stone-800 leading-relaxed whitespace-pre-wrap font-medium text-lg md:text-xl p-2">
                          {recipeText || "Рецепт еще готовится..."}
                        </div>
                      </div>

                      {servingText && (
                        <motion.div 
                          initial={{ opacity: 0, scale: 0.98 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="bg-orange-100/40 p-6 md:p-8 rounded-3xl border-2 border-dashed border-orange-200 relative overflow-hidden print:border-stone-200 print:bg-white"
                        >
                          <div className="absolute top-0 right-0 p-4 opacity-10 blur-[1px] no-print">
                            <ChefHat size={80} />
                          </div>
                          <div className="flex items-center gap-2 mb-4 text-orange-800 font-black text-sm uppercase tracking-wider print:text-stone-800">
                            <span className="text-2xl no-print">✨</span> Секрет шефа: Подача
                          </div>
                          <div className="text-orange-900 leading-relaxed italic text-lg relative z-10 print:text-stone-700">
                            {servingText}
                          </div>
                        </motion.div>
                      )}

                      {/* Print Branding */}
                      <div className="hidden print:block mt-12 pt-8 border-t border-stone-200 text-center text-stone-400 text-xs italic">
                        Рецепт сгенерирован вашим ИИ-Кулинаром • {new Date().toLocaleDateString()}
                      </div>
                    </motion.div>
                  );
                })()}
                </div>
              </div>

              <div className="p-4 bg-white/60 border-t border-orange-50 flex justify-center no-print">
                <button 
                  onClick={() => setActiveRecipe(null)}
                  className="px-8 py-2.5 bg-stone-800 text-white rounded-2xl font-bold text-[13px] tracking-wide shadow-lg shadow-stone-200 hover:bg-stone-700 transition-all active:scale-95"
                >
                  Вернуться в чат
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="w-full max-w-6xl mt-4 px-4 shrink-0 no-print">
        <div className="glass-panel h-16 md:h-20 flex items-center justify-between px-6 md:px-10">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🍳</span>
            <h1 className="text-2xl font-display font-extrabold text-primary tracking-tight">ИИ-Кулинар</h1>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
             <button 
              onClick={() => setShowVoiceSettings(!showVoiceSettings)}
              className="p-2 hover:bg-black/5 rounded-xl transition-all"
            >
              <Volume2 className="w-6 h-6 text-primary" />
            </button>
            <button 
              onClick={() => setShowHistory(!showHistory)}
              className="p-2 hover:bg-black/5 rounded-xl transition-all relative"
            >
              <RotateCcw className="w-6 h-6 text-primary" />
              {(savedRecipes.length > 0 || ingredientHistory.length > 0) && (
                <span className="absolute top-0 right-0 w-2 h-2 bg-red-500 rounded-full" />
              )}
            </button>
            <div className="hidden sm:block text-sm font-bold text-[#2D3436] opacity-70 italic">Голосовой шеф-повар</div>
          </div>
        </div>
      </header>

      {/* Voice Settings Panel */}
      <AnimatePresence>
        {showVoiceSettings && (
          <motion.div 
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            className="w-full max-w-6xl px-4 mt-2 z-50"
          >
            <div className="glass-panel p-6 space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-primary">Настройки голоса</h3>
                <button onClick={() => setShowVoiceSettings(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-stone-500 uppercase">Скорость ({voiceSettings.rate}x)</label>
                  <input 
                    type="range" min="0.5" max="2" step="0.1" 
                    value={voiceSettings.rate} 
                    onChange={e => setVoiceSettings(v => ({ ...v, rate: parseFloat(e.target.value) }))}
                    className="w-full accent-primary"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-stone-500 uppercase">Тон ({voiceSettings.pitch})</label>
                  <input 
                    type="range" min="0" max="2" step="0.1" 
                    value={voiceSettings.pitch} 
                    onChange={e => setVoiceSettings(v => ({ ...v, pitch: parseFloat(e.target.value) }))}
                    className="w-full accent-primary"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-stone-500 uppercase">Выбор голоса</label>
                  <select 
                    value={voiceSettings.voiceURI}
                    onChange={e => setVoiceSettings(v => ({ ...v, voiceURI: e.target.value }))}
                    className="w-full bg-white border border-stone-200 rounded-lg p-2 text-sm"
                  >
                    {availableVoices.map(v => (
                      <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="w-full max-w-6xl flex-1 grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-6 p-4 overflow-hidden relative no-print">
        
        {/* History Sidebar Overlay */}
        <AnimatePresence>
          {showHistory && (
            <motion.aside 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              className="absolute inset-y-0 right-0 w-full md:w-80 z-50 bg-white/95 backdrop-blur-xl border-l border-stone-200 shadow-2xl overflow-y-auto"
            >
              <div className="p-6 space-y-8">
                <div className="flex justify-between items-center">
                  <h2 className="text-xl font-display font-bold text-primary">История</h2>
                  <button onClick={() => setShowHistory(false)} className="p-2 hover:bg-stone-100 rounded-full"><X /></button>
                </div>

                <div className="space-y-4">
                  <h3 className="text-xs font-black uppercase tracking-widest text-stone-400">Сохраненные рецепты</h3>
                  {savedRecipes.length === 0 && <p className="text-sm text-stone-400 italic">Пока пусто...</p>}
                  {savedRecipes.map(r => (
                    <div key={r.id} className="p-4 bg-orange-50 rounded-2xl border border-orange-100 group relative">
                      <div className="font-bold text-stone-800 text-sm mb-1">{r.title}</div>
                      <div className="text-[10px] text-stone-400 mb-2">{new Date(r.timestamp).toLocaleDateString()}</div>
                      <div className="flex gap-2">
                        <button 
                          onClick={() => {
                            const msg: Message = { role: 'assistant', content: r.content, isRecipe: true, timestamp: Date.now() };
                            setMessages(prev => [...prev, msg]);
                            setActiveRecipe(msg);
                          }}
                          className="text-[10px] bg-primary text-white px-3 py-1 rounded-full font-bold"
                        >
                          Открыть
                        </button>
                        <button onClick={() => deleteSavedRecipe(r.id)} className="text-[10px] text-red-400 hover:text-red-600 font-bold">Удалить</button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-4">
                  <h3 className="text-xs font-black uppercase tracking-widest text-stone-400">История ингредиентов</h3>
                  {ingredientHistory.length === 0 && <p className="text-sm text-stone-400 italic">История пуста...</p>}
                  {ingredientHistory.map(item => (
                    <button 
                      key={item.id} 
                      onClick={() => selectFromHistory(item)}
                      className="w-full p-2 bg-white border border-stone-100 rounded-2xl flex items-center gap-3 hover:border-primary transition-all text-left group"
                    >
                      {item.image ? (
                        <img src={item.image} className="w-12 h-12 rounded-lg object-cover" />
                      ) : (
                        <div className="w-12 h-12 bg-stone-100 rounded-lg flex items-center justify-center">🥗</div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-stone-700 truncate">{item.analysis.substring(0, 30)}...</div>
                        <div className="text-[10px] text-stone-400">{new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Left Side: Vision & Actions */}
        <section className="flex flex-col gap-6 overflow-hidden relative">
          {/* Upload Card */}
          <div className="glass-panel flex-1 flex flex-col items-center justify-center text-center p-6 md:p-10 border-3 border-dashed border-primary/30 min-h-[250px]">
            <div className="text-5xl md:text-6xl mb-4">📸</div>
            <h2 className="text-xl md:text-2xl font-display font-bold text-[#2D3436] mb-2">Что в холодильнике?</h2>
            <p className="text-sm md:text-base text-[#636E72] max-w-xs mb-8">Сфотографируйте продукты, и я предложу идеальный рецепт за секунды</p>
            
            <div className="flex flex-col gap-4 w-full max-w-xs">
              <label className="cursor-pointer">
                <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
                <div className="w-full bg-primary text-white py-4 rounded-2xl font-bold text-lg shadow-lg shadow-primary/20 hover:scale-[1.02] transition-transform flex items-center justify-center gap-2">
                  <Camera className="w-5 h-5" />
                  Сделать фото
                </div>
              </label>
              <button 
                onClick={handleUrlUpload}
                className="text-primary font-bold underline decoration-2 underline-offset-4 hover:text-orange-700 transition-colors text-sm md:text-base"
              >
                или загрузить файл по ссылке
              </button>
            </div>
          </div>

          {/* Featured Idea */}
          <div className="glass-panel p-5 flex items-center gap-4 hover:translate-x-1 transition-transform cursor-pointer">
            <div className="w-20 h-20 rounded-xl bg-orange-100 flex items-center justify-center text-2xl">🥗</div>
            <div className="flex-1">
              <div className="text-[10px] uppercase tracking-wider text-success font-black mb-1">Популярно сейчас</div>
              <div className="font-extrabold text-lg text-[#2D3436]">Средиземноморский салат</div>
              <div className="text-xs text-[#636E72]">Томаты, огурцы, сыр фета, оливковое масло</div>
            </div>
            <div className="text-2xl text-primary font-bold">→</div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3 py-2">
            <div className="font-bold text-sm text-[#2D3436] mr-2">Фильтры:</div>
            {[
              { id: 'vegan', label: 'Веган', active: prefs.vegan },
              { id: 'vegetarian', label: 'Вегетарианец', active: prefs.vegetarian },
              { id: 'lactoseFree', label: 'Без лактозы', active: prefs.lactoseFree },
              { id: 'nutFree', label: 'Без орехов', active: prefs.nutFree }
            ].map(p => (
              <button
                key={p.id}
                onClick={() => setPrefs(prev => ({ ...prev, [p.id as keyof Preferences]: !p.active }))}
                className={`px-4 py-2 rounded-full text-xs font-bold border transition-all ${
                  p.active 
                    ? 'bg-success border-success text-white' 
                    : 'bg-white border-black/5 text-[#636E72] hover:border-primary/20'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button 
              onClick={() => setShowPreferences(!showPreferences)}
              className="px-4 py-2 rounded-full border border-dashed border-primary text-primary text-xs font-bold hover:bg-orange-50 transition-colors"
            >
              + Добавить предпочтение
            </button>
          </div>

          <AnimatePresence>
            {showPreferences && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="glass-panel p-4 overflow-hidden"
              >
                <div className="flex flex-wrap gap-2 mb-3">
                  {prefs.custom.map((p, i) => (
                    <span key={i} className="bg-orange-100 text-primary px-3 py-1 rounded-full text-[10px] font-bold flex items-center gap-2">
                      {p}
                      <button onClick={() => removeCustomPref(i)}><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    value={tempCustomPref}
                    onChange={(e) => setTempCustomPref(e.target.value)}
                    placeholder="Напр., без глютена..."
                    className="flex-1 bg-white/80 border border-stone-200 rounded-xl px-4 py-2 text-sm outline-none focus:border-primary"
                    onKeyPress={(e) => e.key === 'Enter' && addCustomPref()}
                  />
                  <button onClick={addCustomPref} className="bg-primary text-white px-4 py-2 rounded-xl text-sm font-bold">ОК</button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Right Side: Chat Area */}
        <section className="flex flex-col h-full min-h-[400px] lg:min-h-0 overflow-hidden relative">
          <div className="glass-panel flex-1 flex flex-col min-h-0 overflow-hidden">
            <div 
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-4 md:p-5 space-y-6 scroll-smooth relative"
            >
              <div className="flex justify-center mb-4">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-300 bg-stone-50 px-3 py-1 rounded-full border border-stone-100">
                  Начало сессии • {new Date().toLocaleDateString()}
                </span>
              </div>

              {messages.map((msg, i) => (
                <motion.div 
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  key={msg.timestamp || i}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className="text-[10px] text-stone-400 mb-1 px-2 font-mono flex items-center gap-1 opacity-60">
                    <Clock className="w-3 h-3" />
                    {new Date(msg.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div className={`message p-4 max-w-[90%] text-[14px] md:text-[15px] leading-relaxed rounded-[22px] shadow-sm relative group ${
                    msg.role === 'user' 
                      ? 'bg-primary text-white rounded-br-[4px] shadow-primary/10' 
                      : 'bg-white text-[#2D3436] rounded-bl-[4px] border border-stone-100'
                  }`}>
                    {msg.image && msg.role === 'user' && (
                      <img 
                        src={msg.image} 
                        className="w-full max-h-48 object-cover rounded-xl mb-3 border border-white/20" 
                        alt="Загруженное фото" 
                      />
                    )}
                    
                    {msg.role === 'assistant' && msg.isRecipe ? (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-primary font-bold text-sm">
                          <ChefHat className="w-4 h-4" />
                          Рецепт найден!
                        </div>
                        <p className="line-clamp-2 text-stone-500 italic text-sm">
                          {msg.content.substring(0, 100)}...
                        </p>
                        <button 
                          onClick={() => setActiveRecipe(msg)}
                          className="w-full py-2 bg-primary text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 hover:bg-orange-600 transition-all shadow-md active:scale-95"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Развернуть рецепт
                        </button>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    )}
                    
                    {msg.role === 'assistant' && msg.isRecipe && (
                      <div className="absolute -right-2 -top-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity no-print">
                        <button 
                          onClick={() => saveRecipe(msg)}
                          className="bg-white text-primary p-2 rounded-full shadow-lg border border-orange-100 hover:scale-110 transition-transform"
                          title="Сохранить рецепт"
                        >
                          <History className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}

              {isAnalyzing && (
                <div className="flex justify-start">
                  <div className="bg-white/80 p-4 rounded-xl shadow-sm flex gap-1">
                    <div className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce" />
                    <div className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce delay-100" />
                    <div className="w-1.5 h-1.5 bg-primary rounded-full animate-bounce delay-200" />
                  </div>
                </div>
              )}

              {hasNewMessage && !isScrolledToBottom && (
                <button 
                  onClick={scrollToBottom}
                  className="sticky bottom-2 left-1/2 -translate-x-1/2 bg-primary text-white px-4 py-2 rounded-full text-xs font-bold shadow-xl flex items-center gap-2 animate-bounce z-10"
                >
                  <ChevronDown className="w-3 h-3" />
                  Новые сообщения
                </button>
              )}
            </div>

            <div className="glass-panel !rounded-none !border-0 !border-t border-black/5 p-4 flex gap-3 items-center">
              <button 
                onClick={toggleListening}
                className={`w-12 h-12 shrink-0 rounded-full flex items-center justify-center transition-all ${
                  isListening ? 'bg-orange-600 scale-110 shadow-lg' : 'bg-accent shadow-accent/30 shadow-md hover:scale-105'
                }`}
              >
                <Mic className={`w-6 h-6 text-white ${isListening ? 'animate-pulse' : ''}`} />
              </button>
              
              <div className="flex-1 relative">
                <input 
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && sendMessage()}
                  placeholder="Спросите Кулинара..."
                  className="w-full bg-white/90 border border-black/10 px-4 md:px-5 py-3 rounded-2xl outline-none focus:border-primary transition-all text-[14px] md:text-[15px]"
                />
              </div>

              <button 
                onClick={sendMessage}
                disabled={!input.trim()}
                className="p-3 shrink-0 bg-primary text-white rounded-2xl hover:bg-orange-600 disabled:opacity-50 transition-colors shadow-lg"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
          </div>
          
          <div className="mt-4 flex justify-between items-center px-2">
            <button 
              onClick={() => {
                synthRef.current?.cancel();
                setMessages([{ role: 'assistant', content: "Что будем готовить сегодня?" }]);
              }}
              className="text-[10px] uppercase font-black tracking-widest text-[#636E72] flex items-center gap-1 hover:text-primary transition-colors"
            >
              <RotateCcw className="w-3 h-3" /> Очистить
            </button>
            <div className="flex gap-2 text-stone-400">
               <button onClick={() => speakText(messages[messages.length-1].content)} className="hover:text-primary transition-colors"><Volume2 className="w-4 h-4" /></button>
               {isSpeaking && <button onClick={stopSpeaking} className="text-accent transition-colors"><VolumeX className="w-4 h-4" /></button>}
            </div>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-6xl px-4 pb-8 mt-4 no-print mx-auto">
        <label className="flex items-center gap-2 mb-4 cursor-pointer group w-fit">
          <div className={`w-10 h-5 rounded-full relative transition-colors ${showDebug ? 'bg-primary' : 'bg-stone-300'}`}>
            <input 
              type="checkbox" 
              className="hidden" 
              checked={showDebug} 
              onChange={() => setShowDebug(!showDebug)} 
            />
            <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${showDebug ? 'left-6' : 'left-1'}`} />
          </div>
          <span className="text-[10px] font-black uppercase tracking-widest text-stone-500 group-hover:text-primary transition-colors">Журнал отладки ИИ</span>
        </label>

        <AnimatePresence>
          {showDebug && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="glass-panel p-6 border-stone-200">
                <div className="flex items-center justify-between mb-4 border-b border-stone-100 pb-2">
                  <div className="flex items-center gap-2">
                    <Terminal size={14} className="text-stone-400" />
                    <h5 className="text-[10px] font-black uppercase tracking-widest text-stone-600">Системные логи обмена информацией</h5>
                  </div>
                  <button 
                    onClick={() => setLogs([])}
                    className="text-[10px] font-black text-red-500 hover:bg-red-50 px-2 py-1 rounded-md uppercase underline"
                  >
                    Очистить
                  </button>
                </div>

                <div className="space-y-3 max-h-96 overflow-y-auto scrollbar-thin rounded-xl p-1">
                  {logs.length === 0 && (
                    <div className="text-center py-8 text-stone-400 text-[10px] font-bold uppercase tracking-widest">
                      Нет активных логов
                    </div>
                  )}
                  {logs.map(log => (
                    <div key={log.id} className="p-4 bg-stone-50/50 rounded-2xl border border-stone-100 text-[11px] font-mono leading-relaxed group shadow-sm">
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest text-white ${
                          log.type === 'request' ? 'bg-blue-400' : 
                          log.type === 'response' ? 'bg-green-500' : 'bg-red-500'
                        }`}>
                          {log.type}
                        </span>
                        <span className="text-stone-400 text-[10px]">{new Date(log.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <div className="text-stone-700 whitespace-pre-wrap break-words border-l-2 border-stone-200 pl-3 py-1">
                        {log.content}
                      </div>

                      {log.usage && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <div className="px-2 py-1 bg-stone-100 rounded text-[9px] font-bold text-stone-500">
                            PROMPT: {log.usage.promptTokenCount}
                          </div>
                          <div className="px-2 py-1 bg-stone-100 rounded text-[9px] font-bold text-stone-500">
                            RESULT: {log.usage.candidatesTokenCount}
                          </div>
                          <div className="px-2 py-1 bg-stone-100 rounded text-[9px] font-bold text-stone-500">
                            TOTAL: {log.usage.totalTokenCount}
                          </div>
                          {log.sessionStats && (
                            <div className="px-2 py-1 bg-blue-50 rounded text-[9px] font-bold text-blue-600 border border-blue-100">
                              SESSION REQ: #{log.sessionStats.count}
                            </div>
                          )}
                        </div>
                      )}

                      {log.analysis && (
                        <div className="mt-3 p-3 bg-orange-50/50 rounded-xl border border-orange-100 text-orange-900 flex gap-2 shadow-inner">
                          <Bug size={14} className="shrink-0 mt-0.5 text-orange-500" />
                          <div className="flex-1">
                            <span className="font-black uppercase text-[8px] tracking-[0.1em] block mb-1 opacity-70">Авто-аналитика системы:</span>
                            <span className="text-stone-800">{log.analysis}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </footer>

      <footer className="py-6 text-[10px] font-black uppercase tracking-widest text-stone-400 opacity-50">
        AI-Кулинар • © 2026 Crafted with Passion
      </footer>
    </div>
  );
}
