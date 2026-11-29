# Ollama Integration

This document explains how MediGuide AI integrates with Ollama for image analysis and AI-powered chat.

## Overview

MediGuide AI uses Ollama to provide local AI capabilities for:
- Image analysis (scanning medicines, prescriptions)
- AI-powered chat responses
- Text generation for clinical decision support

The integration supports two modes:
1. **Local Mode** - Ollama runs locally on user's device
2. **Server Mode** - Backend proxies Ollama requests securely

## Configuration

### Environment Variables

Add these to your `.env` file:

```env
# Ollama Connection
OLLAMA_ENDPOINT=http://localhost:11434  # Default Ollama server URL
OLLAMA_MODEL=llama3                     # Default text model
OLLAMA_VISION_MODEL=llava                # Vision model for image scanning
OLLAMA_API_KEY=your_ollama_api_key_here  # Optional for cloud proxy

# Backend Features
ENABLE_OLLAMA_AI=true                    # Enable Ollama integration
OLLAMA_TIMEOUT=60000                    # Request timeout in milliseconds
```

### Frontend Environment Variables

For frontend access, add to your environment configuration:

```env
# Local mode: no API key needed
VITE_OLLAMA_ENDPOINT=http://localhost:11434
VITE_OLLAMA_MODEL=llama3
VITE_OLLAMA_VISION_MODEL=llava
```

## API Endpoints

### Backend AI Proxy Routes

The backend provides secure AI endpoints via `/api/ai/`:

#### Generate AI Response
```
POST /api/ai/generate

Request:
{
  "system": "System prompt here",
  "parts": [{"text": "User query"}],
  "history": [],
  "lang": "en"
}

Response:
{
  "text": "AI-generated response",
  "model": "llama3"
}
```

#### Analyze Image
```
POST /api/ai/analyze-image

Request:
{
  "image": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD...",
  "prompt": "Describe this medicine image"
}

Response:
{
  "text": "Detailed analysis of the image",
  "model": "llava"
}
```

## Frontend Usage

### Image Analysis Components

#### Medicine Scanner (`js/components/scanner.js`)

The scanner component analyzes uploaded medicine images:

```javascript
// Medicine image analysis
const prompt = `Look at this photo of a medicine. Return in format:
NAME: <brand or "unclear">
Strength: <mg/mg>
Used for: <indication>
Check: <confirmation required>`;

const result = await analyzeImage(file, prompt);
```

#### Prescription Analyzer (`js/components/scanner.js`)

The prescription analyzer extracts text from prescriptions:

```javascript
// Prescription image analysis
const prompt = `This is a photo or PDF of a prescription.
Return ONLY valid JSON:
{"medicines":[{"name":"","strength":"","frequency":"","days":""}],"notes":""}`;

const result = await analyzeImage(file, prompt);
```

### AI Chat Integration

The AI chat system uses the backend proxy for responses:

```javascript
// Using the ollama.js service
import { ask } from './services/ollama.js';

const response = await ask({
  system: SYSTEM_PROMPT,
  parts: [{ text: userMessage }],
  lang: currentLanguage
});
```

## Local Mode Configuration

### Requirements

1. **Install Ollama**
   - Download from https://ollama.ai/
   - Run `ollama serve` to start the local server

2. **Pull Required Models**
   ```bash
   ollama pull llama3    # Text model for chat
   ollama pull llava      # Vision model for image analysis
   ```

3. **Set Environment Variables**
   ```env
   OLLAMA_ENDPOINT=http://localhost:11434
   OLLAMA_MODEL=llama3
   OLLAMA_VISION_MODEL=llava
   ```

### Benefits

- **Privacy**: All AI processing happens locally
- **No API Keys**: No external service dependencies
- **Offline Capability**: Works without internet connection
- **Performance**: Lower latency for local requests

## Server Mode Configuration

### Requirements

1. **Backend Configuration**
   ```env
   OLLAMA_API_KEY=your_ollama_api_key_here  # For cloud proxy
   SECRET_KEY=your_super_secret_key_here
   ```

2. **Set OLLAMA_ENDPOINT**
   ```env
   OLLAMA_ENDPOINT=https://your-ollama-proxy.com/v1
   ```

### Benefits

- **Security**: AI keys never exposed in browser
- **Scalability**: Can use cloud-based Ollama instances
- **Admin Control**: Centralized AI model management
- **Monitoring**: Backend logging and analytics

## Mode Detection

The application automatically detects the best mode:

1. **Health Check**: `/api/health` endpoint returns AI readiness status
2. **Automatic Fallback**: If server mode fails, falls back to local mode
3. **User Preference**: Can force specific mode via configuration

### Mode Switching

```javascript
// Check current mode
const isServerReady = await backend.serverAiReady();

// Force local mode if server not available
if (!isServerReady) {
  await switchToLocalMode();
}
```

## Error Handling

### Common Issues

#### Ollama Not Running
```
Error: "Ollama service not reachable. Is it running?"
```

**Solution**: Start Ollama with `ollama serve`

#### Model Not Found
```
Error: "Model 'llava' not found. Run: ollama pull llava"
```

**Solution**: Pull the required model with `ollama pull <model-name>`

#### Network Timeout
```
Error: "Request timeout after 60000ms"
```

**Solution**: Increase `OLLAMA_TIMEOUT` or check network connectivity

#### API Key Issues
```
Error: "Ollama API key not configured"
```

**Solution**: Set `OLLAMA_API_KEY` in environment variables for cloud proxy

## Development

### Running Tests

```bash
# Python tests (backend)
python -m pytest tests/ -v

# Node.js tests (frontend)
npm test

# Full test suite
npm run test
```

### Local Development

```bash
# Start backend
uvicorn backend.main:app --reload

# Start frontend
npm start

# Both together (alternative)
docker-compose -f docker-compose.yml up -d
```

### Debugging

#### Enable Verbose Logging

```env
LOG_LEVEL=debug
OLLAMA_DEBUG=true
```

#### Check Ollama Status

```bash
# Check if Ollama is running
ollama list

# Test Ollama endpoint
curl http://localhost:11434/api/tags
```

## Migration Guide

### From Ollama to Ollama (no migration needed)

The migration from the old Gemini-based system to Ollama is already complete.

1. **Environment Variables**
   ```env
   # Ollama settings
   OLLAMA_ENDPOINT=http://localhost:11434
   OLLAMA_MODEL=llama3
   OLLAMA_VISION_MODEL=llava
   ```

2. **Frontend Code** - Already uses the Ollama service
   ```javascript
   // New Ollama service
   import { ask } from './services/ollama.js';
   ```

3. **Configuration**
   ```javascript
   // Ollama configuration
   const OLLAMA_CONFIG = {
     apiEndpoint: '/api/ai/generate',
     model: 'llama3',
     visionModel: 'llava'
   };
   ```

## Performance Optimization

### Local Mode Optimizations

1. **Model Caching**
   ```javascript
   // Cache downloaded models
   const modelCache = new Map();
   ```

2. **Request Batching**
   ```javascript
   // Batch multiple image analyses
   const batchPromises = files.map(file => analyzeImage(file, prompt));
   const results = await Promise.all(batchPromises);
   ```

3. **Memory Management**
   ```javascript
   // Dispose of large images after processing
   URL.revokeObjectURL(tempImageUrl);
   ```

### Server Mode Optimizations

1. **Connection Pooling**
   ```python
   # Use connection pooling in backend
   import httpx
   
   @router.post("/ai/generate")
   async def generate_ai(req: AiGenerateRequest):
       async with httpx.AsyncClient(pool_limit=100) as client:
           # Make request
   ```

2. **Response Caching**
   ```python
   # Cache frequent responses
   from fastapi import Response
   import hashlib
   
   def cache_key(request_data):
       return hashlib.md5(json.dumps(request_data, sort_keys=True).encode()).hexdigest()
   ```

## Monitoring

### Backend Metrics

The backend provides AI integration metrics:

```json
{
  "ollama_status": "healthy",
  "model_load_time": 2500,
  "active_sessions": 42,
  "request_rate": 120,
  "error_rate": 0.01,
  "cache_hit_ratio": 0.85
}
```

### Frontend Monitoring

```javascript
// Track Ollama performance
const ollamaMetrics = {
  startTime: performance.now(),
  endTime: null,
  success: false,
  error: null,
  model: null,
  
  log() {
    const duration = this.endTime - this.startTime;
    console.log('Ollama metrics:', {
      duration,
      success: this.success,
      error: this.error,
      model: this.model
    });
  }
};
```

## Security Considerations

### Local Mode Security

- **No External Network Calls**: All processing happens locally
- **No API Keys**: No sensitive credentials exposed
- **File Isolation**: Each analysis runs in its own process

### Server Mode Security

- **API Key Protection**: Keys stored only on backend
- **Request Validation**: All requests validated before processing
- **Rate Limiting**: Prevent abuse of AI services
- **Audit Logging**: Track all AI interactions

## Troubleshooting

### FAQ

**Q: Why is Ollama slow?**
A: Check model download status and ensure sufficient RAM.

**Q: How much RAM do I need?**
A: Llava requires at least 8GB RAM for image analysis.

**Q: Can I use multiple Ollama instances?**
A: Yes, configure different endpoints for different environments.

**Q: What models work best?**
A: Llama 3, Mistral, and Llava are well-tested with MediGuide AI.

## Future Enhancements

### Planned Features

1. **Multi-Model Support**
   - Automatic model selection based on task
   - Model performance monitoring and optimization

2. **Advanced Vision Models**
   - OCR integration for prescription text extraction
   - Medicine identification with confidence scoring

3. **Local Fine-tuning**
   - Ability to fine-tune models on medical terminology
   - Custom prompts for specific use cases

4. **Edge Computing**
   - Support for distributed Ollama instances
   - Load balancing across multiple devices

## Conclusion

Ollama integration provides MediGuide AI with flexible, secure AI capabilities that work in both local and server modes. The integration balances privacy, security, and functionality to deliver a robust medical AI assistant.
