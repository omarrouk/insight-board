# InsightBoard

> Browse the latest available headlines and request AI summaries when you need them.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Node](https://img.shields.io/badge/node-%3E%3D22.13.0-brightgreen)
![Next.js](https://img.shields.io/badge/Next.js-16-black)

## ✨ Features

- **News feed** - Browse the latest headlines available through GNews
- **AI Summaries** - Guests and signed-in users can press **Summarize article** on any dashboard card. Only that article is requested. The summary scrolls inside the card, without changing its height.
- **Pagination** - Use Previous and Next below the feed to browse up to 10 results per page. Changing a filter or search returns you to page 1.
- **Smart Filtering** - Browse by categories like Tech, Science, Business, and more
- **Personal Collections** - Save your favorite articles for later reading
- **Quick Search** - Find exactly what you're looking for
- **Dark Mode** - Easy on the eyes, day or night
- **Accounts** - Register, sign in with JWT authentication, and manage your profile
- **Mobile-Friendly** - Looks great on any device

## 🏗️ Architecture

```
┌─────────────┐      ┌─────────────┐      ┌─────────────┐
│   Next.js   │─────▶│   Express   │─────▶│  MongoDB    │
│  Frontend   │      │   Backend   │      │   Atlas     │
│  (Vercel)   │      │  (Render)   │      │             │
└─────────────┘      └──────┬──────┘      └─────────────┘
                            │
                     ┌──────┴──────┐
                     │   External  │
                     │     APIs    │
                     ├─────────────┤
                     │   GNews     │
                     │ OpenRouter  │
                     └─────────────┘
```

## 📁 Project Structure

```
insight-board/
├── frontend/          # Next.js app
│   └── src/
│       ├── app/       # Routes and globals.css
│       ├── components/
│       └── lib/       # API client, state and utilities
├── backend/           # Express API
│   ├── src/           # Controllers, middleware, models, routes and services
│   ├── tests/         # Jest regression tests
│   └── server.js
└── docs/
```

## 🚀 Getting started

Use Node.js 22.13 or newer (the project checks run on Node 22), npm, a supported MongoDB instance or Atlas cluster, and API keys for GNews and OpenRouter.

```bash
git clone https://github.com/omarrouk/insight-board.git
cd insight-board
npm ci
npm run install:all
cp backend/.env.example backend/.env
cp frontend/.env.local.example frontend/.env.local
```

Set the database URI, a strong JWT secret and the API keys in `backend/.env`. Run `npm run dev:backend` and `npm run dev:frontend` in two terminals, both starting at the repository root. Alternatively run `npm run dev` from the root. Open the [frontend](http://localhost:3000) or check the [backend health endpoint](http://localhost:5000/health).

## 🔧 Environment Variables

### Backend (.env)

```env
PORT=5000
MONGODB_URI=your_mongodb_atlas_connection_string
JWT_SECRET=generate_a_strong_random_secret
GNEWS_API_KEY=get_from_gnews_io
OPENROUTER_API_KEY=get_from_openrouter_ai
NODE_ENV=development
CORS_ORIGIN=http://localhost:3000
```

### Frontend (.env.local)

```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
```

## 📚 Documentation

Check out the `/docs` folder for detailed guides:

- **API Reference** - Complete API endpoint documentation
- **Development Guide** - Step-by-step development instructions
- **Deployment Guide** - How to deploy to production

## 🧪 Testing

After installation, run these from the repository root:

```bash
npm run lint
npm test
npm run build
```

The backend tests cover authentication and profile validation, password changes,
news pagination, category/search staging and summary behavior. External APIs and
MongoDB operations are mocked; no API keys or running database are required for
`npm test`. The frontend is checked by lint and a production build.

## 🚢 Deployment

The app is designed to deploy easily:

- **Frontend** → Vercel (recommended)
- **Backend** → Render or Railway
- **Database** → MongoDB Atlas

See `/docs/DEPLOYMENT.md` for detailed instructions.

## 🛠️ Tech Stack

**Frontend:**

- Next.js 16 (App Router)
- React 19
- TailwindCSS
- Axios
- TanStack Query

**Backend:**

- Node.js
- Express.js
- MongoDB with Mongoose
- JWT for authentication
- Bcrypt for password hashing

**External Services:**

- GNews for news aggregation
  - The news API supports `page` and `limit` for headlines, categories, and search. It defaults to 10 articles per page; higher limits depend on your GNews plan. See the [API reference](docs/API_REFERENCE.md).
- OpenRouter for on-demand summaries using `nvidia/nemotron-3.5-lightning:free`, with reasoning disabled and no paid fallback
- MongoDB Atlas for database
- Vercel for frontend hosting
- Render for backend hosting

## Caching and preferences

The frontend reuses recent query results. Generated summaries are cached per
article in MongoDB. Neither is a general cache for backend responses. The
available headlines and their freshness depend on GNews. Saved categories are
stored on your account, while the dashboard filter and browser theme are local
controls.

## 🔒 Security

- JWT token authentication
- Password hashing with bcrypt
- Environment variable protection
- CORS configuration
- Input validation and sanitization

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

Package metadata lists MIT. This repository does not currently include a standalone license file.

## 👤 Author

Omar Rouk

- GitHub: [@Omar Rouk](https://github.com/omarrouk)
- LinkedIn: [Omar Rouk](https://linkedin.com/in/omarrouk)

## 🙏 Acknowledgments

- GNews for news data
- OpenRouter for AI capabilities
- The open-source community

---

**Built with ❤️ to demonstrate full-stack development skills**
