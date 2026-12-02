import os
import re
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from dotenv import load_dotenv
from langchain_community.vectorstores import FAISS
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import PromptTemplate
from langchain_core.runnables import RunnableLambda, RunnableParallel, RunnablePassthrough
from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter
from youtube_transcript_api import (
    NoTranscriptFound,
    TranscriptsDisabled,
    VideoUnavailable,
    YouTubeTranscriptApi,
)

# Load .env from the project directory so running from any cwd works
load_dotenv(Path(__file__).resolve().parent / ".env")

VIDEO_ID_PATTERN = re.compile(r"^[a-zA-Z0-9_-]{11}$")


def extract_video_id(url_or_id: str) -> str:
    """Extract the 11-character YouTube video ID from a URL or raw ID."""
    value = (url_or_id or "").strip()
    if not value:
        raise ValueError("Please provide a YouTube video link.")

    if VIDEO_ID_PATTERN.match(value):
        return value

    # Handle URLs missing scheme like youtube.com/watch?v=...
    if not value.startswith(("http://", "https://")):
        value = "https://" + value

    parsed = urlparse(value)
    host = (parsed.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]

    video_id = None

    if host == "youtu.be":
        candidate = parsed.path.lstrip("/").split("/")[0]
        if VIDEO_ID_PATTERN.match(candidate):
            video_id = candidate
    elif host in {"youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"}:
        if parsed.path == "/watch":
            qs = parse_qs(parsed.query)
            candidate = qs.get("v", [None])[0]
            if candidate and VIDEO_ID_PATTERN.match(candidate):
                video_id = candidate
        else:
            parts = [p for p in parsed.path.split("/") if p]
            if len(parts) >= 2 and parts[0] in {"shorts", "embed", "live", "v"}:
                candidate = parts[1]
                if VIDEO_ID_PATTERN.match(candidate):
                    video_id = candidate

    if not video_id:
        raise ValueError(
            "Could not extract a valid YouTube video ID from that link. "
            "Try a standard link like https://www.youtube.com/watch?v=..."
        )

    return video_id


def format_docs(retriever_docs) -> str:
    return "\n\n".join(doc.page_content for doc in retriever_docs)


def fetch_transcript_text(video_id: str) -> tuple[str, str]:
    """Fetch transcript text using YouTubeTranscriptApi (preferring English, falling back if needed)."""
    api_instance = YouTubeTranscriptApi()
    language_used = "en"

    try:
        transcript_list = api_instance.fetch(video_id, languages=["en"])
    except NoTranscriptFound:
        # Fallback: check available transcripts (regional English first, then any available)
        transcript_meta = api_instance.list(video_id)
        available = list(transcript_meta)
        if not available:
            raise NoTranscriptFound(video_id, ["en"], {})

        selected = next(
            (t for t in available if t.language_code.startswith("en")),
            available[0],
        )
        language_used = selected.language_code
        transcript_list = selected.fetch()

    try:
        transcript = " ".join(chunk.text for chunk in transcript_list)
    except AttributeError:
        transcript = " ".join(chunk["text"] for chunk in transcript_list)

    if not transcript.strip():
        raise ValueError("The fetched transcript is empty.")

    return transcript, language_used


def build_qa_chain(video_id: str) -> dict:
    """Build the RAG chain for a given YouTube video_id using the ChatBot.py pipeline."""
    transcript, language_used = fetch_transcript_text(video_id)

    splitter = RecursiveCharacterTextSplitter(chunk_size=850, chunk_overlap=200)
    chunks = splitter.create_documents([transcript])

    embeddings = GoogleGenerativeAIEmbeddings(model="gemini-embedding-2")
    vector_store = FAISS.from_documents(chunks, embeddings)

    retriever = vector_store.as_retriever(search_type="similarity", search_kwargs={"k": 4})

    prompt = PromptTemplate(
        template="""
        you are a heplfull AI expert assistant.
      answer only from the provided transcript context.
      if the context is insufficient, just say you dont know.
      {context}
      question:{question}
    """,
        input_variables=["context", "question"],
    )

    model = ChatGoogleGenerativeAI(model="gemini-3.6-flash")

    parallel_chain = RunnableParallel(
        {
            "context": retriever | RunnableLambda(format_docs),
            "question": RunnablePassthrough(),
        }
    )

    parser = StrOutputParser()
    main_chain = parallel_chain | prompt | model | parser

    return {
        "video_id": video_id,
        "language": language_used,
        "chunk_count": len(chunks),
        "transcript_chars": len(transcript),
        "transcript_words": len(transcript.split()),
        "chunks_preview": [c.page_content for c in chunks[:8]],
        "chain": main_chain,
    }






#---------------------------------------------------------------------------------------------------------------------------------------------------------------------

# import os

# from youtube_transcript_api import YouTubeTranscriptApi,TranscriptsDisabled
# from langchain_google_genai import GoogleGenerativeAIEmbeddings,ChatGoogleGenerativeAI
# from dotenv import load_dotenv
# from langchain_text_splitters import RecursiveCharacterTextSplitter
# from langchain_core.prompts import PromptTemplate
# from langchain_community.vectorstores import FAISS

# load_dotenv()



# from requests import exceptions
# video_id="TjPPIf-M6KE"


# try:
#     api_instans=YouTubeTranscriptApi()
#     transcript_list=api_instans.fetch(video_id,languages=['en'])

#     try:
#         transcript=" ".join(chunk.text for chunk in transcript_list)
#     except AttributeError:
#         transcript=" ".join(chunk["text"] for chunk in transcript_list)

#     #print("videotranscript is loaded sucessfully")
# except Exception as e:
#     print("videotranscript is not loaded")


# #print(transcript_list)





# splitter=RecursiveCharacterTextSplitter(chunk_size=850,chunk_overlap=200)
# chunks=splitter.create_documents([transcript])
# #print(len(chunks))





# embeddings=GoogleGenerativeAIEmbeddings(model="gemini-embedding-2")
# vector_store=FAISS.from_documents(chunks,embeddings)
# #print(vector_store.get_by_ids)




# retriever=vector_store.as_retriever(search_type="similarity",search_kwargs={"k":4})
# #print(retriever.invoke("what is ai"))





# prompt=PromptTemplate(
#     template="""
#         you are a heplfull AI expert assistant.
#       answer only from the provided transcript context.
#       if the context is insufficient, just say you dont know.
#       {context}
#       question:{question}
#     """,
#     input_variables=['context',' question']
# )


# # question= "is the topic of AI discussed in this video? if yes then what was discussed"
# # retriever_docs=retriever.invoke(question)
# #print(retriever_docs)



# # context_text="\n\n".join(doc.page_content for doc in retriever_docs)
# #print(context_text)



# # final_prompt=prompt.invoke({"context":context_text,"question":question})
# #print(final_prompt)




# # answer=model.invoke(final_prompt)
# #print(answer.content)





# from langchain_core.runnables import RunnableParallel, RunnablePassthrough,RunnableLambda
# from langchain_core.output_parsers import StrOutputParser

# def format_docs(retriver_docs):
#     context_text="\n\n".join(doc.page_content for doc in retriver_docs)
#     return context_text






# model=ChatGoogleGenerativeAI(model='gemini-3.6-flash')

# parallel_chain=RunnableParallel({
#     'context':retriever | RunnableLambda(format_docs),
#     'question': RunnablePassthrough()
# })

# parser=StrOutputParser()
# main_chain=parallel_chain | prompt |model | parser


# answer=(input("Enter Your Question :"))

# print(main_chain.invoke(answer))



#---------------------------------------------------------------------------------------------------------------------------------------------------------------------