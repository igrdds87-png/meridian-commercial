# IA grátis da Meridian: como ligar

O app só chama a IA quando o motor local não entende a frase. A função `meridian-llm`
traduz a frase em um comando JSON e o app executa. Nenhum dado seu vai para os provedores:
só a frase, a data de hoje, os nomes das listas e as categorias.

## 1. Criar as chaves (todas grátis, sem cartão)
Faça só as que quiser. A função pula as que não tiverem chave. Ordem de uso:
1. Gemini: aistudio.google.com, "Get API key"
2. Groq: console.groq.com, "API Keys"
3. OpenRouter: openrouter.ai, "Keys" (modelos `:free`)
4. Mistral: console.mistral.ai, plano Experiment (exige aceitar o uso dos dados para treino)
5. Cloudflare: dash.cloudflare.com, Workers AI, chave de API e ID da conta

NUNCA cole chave em chat ou no código.

## 2. Guardar as chaves no Supabase (painel > Edge Functions > Secrets)
GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, MISTRAL_API_KEY,
CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID.
Opcional: LLM_DAILY_LIMIT (padrão 30) e GEMINI_MODEL, GROQ_MODEL, OPENROUTER_MODEL,
MISTRAL_MODEL, CLOUDFLARE_MODEL. Os nomes de modelo grátis mudam: se um provedor
começar a falhar, confira o nome do modelo no site dele e troque aqui, sem mexer no código.

## 3. Subir
- Rodar a migração `20261219120000_llm_usage.sql` (SQL Editor do Supabase).
- Publicar a função `meridian-llm` (com JWT verificado, que é o padrão).
- Publicar o app como 2.3.0-code.

## 4. Testar
Entrar na conta da nuvem e dizer algo que o motor local não entenda, por exemplo
"põe aí um lembrete pra eu ligar pro seu João sexta de manhã". Sem login ou sem chave,
o app responde "não entendi" e o motor local segue funcionando.
