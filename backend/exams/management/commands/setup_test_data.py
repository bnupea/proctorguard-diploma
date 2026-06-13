import os
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from exams.models import Exam, ExamSession, Question, Choice
from security.models import UserProfile
from django.utils import timezone

class Command(BaseCommand):
    help = 'Creates test data for the proctoring system'

    def handle(self, *args, **kwargs):
        User = get_user_model()
        
        # Create Proctors
        proctors = []
        for i in range(1, 4):
            p, created = User.objects.get_or_create(username=f'proctor{i}', defaults={'is_staff': True})
            if created:
                p.set_password('proctor')
                p.save()
            UserProfile.objects.get_or_create(user=p, defaults={'role': UserProfile.ROLE_PROCTOR})
            proctors.append(p)
            self.stdout.write(self.style.SUCCESS(f'Created proctor {p.username}'))

        # Create Students
        students_data = [
            ('student1', 'Software Engineering', 3),
            ('student2', 'Computer Science', 2),
            ('student3', 'Cybersecurity', 4),
            ('student4', 'IT Management', 1),
            ('student5', 'Big Data Analysis', 3),
        ]
        
        students = []
        for username, major, year in students_data:
            s, created = User.objects.get_or_create(username=username)
            if created:
                s.set_password('student')
                s.save()
            UserProfile.objects.get_or_create(user=s, defaults={
                'role': UserProfile.ROLE_STUDENT,
                'major': major,
                'course_year': year
            })
            students.append(s)
            self.stdout.write(self.style.SUCCESS(f'Created student {s.username}'))

        def create_questions(exam, qs_data):
            for i, q in enumerate(qs_data, 1):
                question = Question.objects.create(exam=exam, text=q['text'], question_type=Question.SINGLE_CHOICE, order=i, points=10)
                for j, choice_text in enumerate(q['choices'], 1):
                    Choice.objects.create(question=question, text=choice_text, is_correct=(j-1 == q['correct_idx']), order=j)

        # 1. Exam: Cybersecurity Fundamentals
        exam1, created = Exam.objects.get_or_create(title='Final Examination - Cybersecurity Fundamentals', created_by=proctors[0], duration_minutes=45)
        if created:
            exam1.proctors.add(proctors[0], proctors[1])
            qs_data = [
                {"text": "What is the primary goal of a DDoS attack?", "choices": ["Steal data", "Overwhelm the system", "Install malware", "Encrypt files"], "correct_idx": 1},
                {"text": "Which of these is a symmetric encryption algorithm?", "choices": ["RSA", "ECC", "AES", "Diffie-Hellman"], "correct_idx": 2},
                {"text": "What does CIA stand for in security?", "choices": ["Confidentiality, Integrity, Availability", "Cyber, Intelligence, Agency", "Control, Identity, Access", "Computer, Internet, Architecture"], "correct_idx": 0},
                {"text": "What is a zero-day vulnerability?", "choices": ["A bug fixed in 0 days", "An unknown vulnerability to the vendor", "A bug that causes 0 damage", "A fake vulnerability"], "correct_idx": 1},
                {"text": "Which protocol is used for secure web browsing?", "choices": ["HTTP", "FTP", "HTTPS", "Telnet"], "correct_idx": 2},
                {"text": "What is phishing?", "choices": ["A firewall technique", "Social engineering attack", "Network scanning", "Data encryption"], "correct_idx": 1},
                {"text": "Which tool is commonly used for network packet analysis?", "choices": ["Nmap", "Wireshark", "Metasploit", "Burp Suite"], "correct_idx": 1},
                {"text": "What is the purpose of a firewall?", "choices": ["Encrypt hard drives", "Filter network traffic", "Speed up internet", "Store passwords"], "correct_idx": 1},
                {"text": "What does a VPN provide?", "choices": ["Faster download speeds", "Secure encrypted tunnel", "Free internet access", "Cloud storage"], "correct_idx": 1},
                {"text": "What is multi-factor authentication (MFA)?", "choices": ["Using multiple passwords", "Requiring multiple types of credentials", "Sharing passwords", "Using a password manager"], "correct_idx": 1},
            ]
            create_questions(exam1, qs_data)

        # 2. Exam: Advanced Operating Systems
        exam2, created = Exam.objects.get_or_create(title='Midterm - Advanced Operating Systems', created_by=proctors[1], duration_minutes=60)
        if created:
            exam2.proctors.add(proctors[1], proctors[2])
            qs_data = [
                {"text": "Difference between process and thread?", "choices": ["Thread has own memory space", "Process has own memory space", "They are identical", "Thread is heavier"], "correct_idx": 1},
                {"text": "What is a page fault?", "choices": ["Accessing unmapped virtual page", "Hardware failure", "CPU overheat", "Syntax error"], "correct_idx": 0},
                {"text": "Which scheduling algorithm gives minimum average waiting time?", "choices": ["FCFS", "SJF", "Round Robin", "Priority"], "correct_idx": 1},
                {"text": "What is a deadlock?", "choices": ["System crash", "Processes waiting for each other indefinitely", "Memory leak", "Infinite loop"], "correct_idx": 1},
                {"text": "What is thrashing?", "choices": ["Excessive CPU usage", "Excessive disk I/O due to page faults", "Network congestion", "Rapid process creation"], "correct_idx": 1},
            ]
            create_questions(exam2, qs_data)

        # 3. Exam: Software Architecture
        exam3, created = Exam.objects.get_or_create(title='Quiz - Software Architecture Patterns', created_by=proctors[0], duration_minutes=30)
        if created:
            exam3.proctors.add(proctors[0])
            qs_data = [
                {"text": "Best pattern for loosely coupled systems?", "choices": ["Monolith", "Microservices", "Spaghetti", "God Object"], "correct_idx": 1},
                {"text": "What does SOLID stand for?", "choices": ["5 design principles", "Database architecture", "Security model", "Network protocol"], "correct_idx": 0},
            ]
            create_questions(exam3, qs_data)

        # Create active sessions
        ExamSession.objects.get_or_create(exam=exam1, user=students[0], id="00000000-0000-0000-0000-000000000001", defaults={'device_fingerprint': 'test_device_1', 'status': 'submitted', 'grade': 80})
        ExamSession.objects.get_or_create(exam=exam1, user=students[1], id="00000000-0000-0000-0000-000000000002", defaults={'device_fingerprint': 'test_device_2', 'status': 'active', 'started_at': timezone.now()})
        ExamSession.objects.get_or_create(exam=exam2, user=students[2], id="00000000-0000-0000-0000-000000000003", defaults={'device_fingerprint': 'test_device_3', 'status': 'blocked', 'locked_reason': 'Multiple faces detected'})
        
        self.stdout.write(self.style.SUCCESS('Data seeding complete.'))
